'use strict';

// What Kip says and when: his picture of the day (kip/day.js), what is worth saying (kip/director.js), news that stays
// until it is dismissed, and the buttons in his bubble (features/today/kipVoice.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Data = require('../../src/renderer/kip/data');
const Day = require('../../src/renderer/kip/day');
const Director = require('../../src/renderer/kip/director');
const { FACES, NAMED } = require('../../src/renderer/kip/faces');
const { DAY_CODES } = require('../../src/shared/classSchedule');

const ROOT = path.join(__dirname, '..', '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const START = new Date(2026, 2, 10, 9, 0).getTime(); // a Tuesday morning
const pad = (n) => String(n).padStart(2, '0');

const dayAt = (ms, over = {}) => Day.buildDay({ now: new Date(ms), schedule: null, todos: [], stats: {}, ...over });
const task = (id, ms, over = {}) => {
  const d = new Date(ms);
  return { id, title: `Task ${id}`, completed: false, dueDate: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, dueTime: `${pad(d.getHours())}:${pad(d.getMinutes())}`, ...over };
};
/** A director that was last here `ago` before START, and what it wants remembered. */
function mind(memory = { seen: START - HOUR, said: {} }) {
  const kept = { memory };
  kept.director = Director.create({ memory, onMemory: (m) => { kept.memory = m; }, random: () => 0.5 });
  return kept;
}
/** Runs the clock in his five-second ticks. Returns [seconds, moment, about] for everything he says. */
function listen(director, from, to, make, audience = {}) {
  const heard = [];
  for (let t = from; t <= to; t += 5000) {
    director.look(make(t));
    const m = director.next(t, audience);
    if (m) heard.push([Math.round((t - from) / 1000), m.id, m.vars.urgentTitle || m.vars.examTitle || '']);
  }
  return heard;
}

test('his lines: enough of them, none written twice, no long dashes, and every face and channel exists', () => {
  const lines = Object.values(Data.MESSAGE_BANK).flat();
  assert.ok(lines.length >= 600, `only ${lines.length}`);
  assert.equal(new Set(lines).size, lines.length);
  for (const line of lines) {
    const { text, face, channel } = Data.parseLine(line);
    assert.doesNotMatch(line, /[\u2013\u2014]/, line);
    assert.ok(text && (FACES[face] || NAMED[face]), `${face}: ${line}`);
    assert.ok(!channel || channel === 'standby' || Data.KIP_CHANNELS[channel], `${channel}: ${line}`);
  }
  for (const [id, m] of Object.entries(Director.MOMENTS)) if (m.bank) assert.ok(Data.MESSAGE_BANK[m.bank]?.length, `${id} has nothing to say`);
  for (const face of Data.EXPRESSION_CATALOG) assert.ok(FACES[face] || NAMED[face], `addons may ask for ${face}`);
});

test('every {word} in his lines is one he can fill in', () => {
  const known = new Set([...Object.keys(Day.varsOf(dayAt(START))), 'search', 'pomodoro', 'newLevel', 'rankTitle', 'unlockedText', 'doneTitle', 'timerMinutes', 'timerPlural']);
  for (const line of Object.values(Data.MESSAGE_BANK).flat()) {
    for (const [, word] of line.matchAll(/\{(\w+)\}/g)) assert.ok(known.has(word), `{${word}} in: ${line}`);
  }
});

test('an exam is said soon, stays up, survives a restart, and is gone for good once dismissed', () => {
  const exam = task('exam', START + 75 * HOUR, { isExam: true, title: 'Networks test' });
  const make = (t) => dayAt(t, { todos: [exam] });
  let kip = mind({ seen: START - 10 * HOUR, said: {} });
  const first = listen(kip.director, START, START + 3 * HOUR, make);
  assert.deepEqual(first.map((m) => m[1]), ['morning', 'exam'], 'a hello, the exam, and no small talk over it');
  assert.ok(first[1][0] <= 30, 'within half a minute');
  assert.equal(kip.director.keeping().id, 'exam');
  assert.equal(kip.director.keeping({ focusing: true }), null, 'it waits while you focus');

  kip = mind(kip.memory);
  assert.ok(listen(kip.director, START + 3 * HOUR, START + 4 * HOUR, make).some((m) => m[1] === 'exam'), 'said again after a restart');
  kip.director.dismiss(kip.director.keeping());
  assert.equal(kip.director.keeping(), null);
  kip = mind(kip.memory);
  assert.ok(!listen(kip.director, START + 4 * HOUR, START + 5 * HOUR, make).some((m) => m[1] === 'exam'), 'dismissed means dismissed');
});

test('news lets go by itself when it is over', () => {
  const exam = task('exam', START + 75 * HOUR, { isExam: true });
  const { director } = mind();
  listen(director, START, START + MIN, (t) => dayAt(t, { todos: [exam] }));
  assert.ok(director.keeping());
  director.look(dayAt(START + 2 * MIN, { todos: [{ ...exam, completed: true }] }));
  assert.equal(director.keeping(), null);
});

test('two deadlines on one day are two things to say', () => {
  const { director } = mind();
  const todos = [task('a', START + 5 * HOUR), task('b', START + 9 * HOUR)];
  const heard = listen(director, START, START + 30 * MIN, (t) => dayAt(t, { todos }));
  assert.deepEqual(heard.map((m) => m[2]).sort(), ['Task a', 'Task b']);
  director.dismiss(director.keeping());
  assert.ok(director.keeping(), 'the other one is still up');
});

test('a class about to start goes before everything else, also while you focus or he is tucked away', () => {
  const soon = { key: 'z', code: 'IT9999', location: 'Room 1', startsAt: START + 8 * MIN, endsAt: START + 68 * MIN, course: null };
  const make = (t) => ({ ...dayAt(t, { todos: [task('a', START + 5 * HOUR)] }), classSoon: t < soon.startsAt ? soon : null, classNext: soon });
  const { director } = mind();
  assert.deepEqual(listen(director, START, START + 4 * MIN, make).map((m) => m[1]), ['classSoon']);
  director.dismiss(director.keeping());
  assert.deepEqual(listen(director, START + 4 * MIN, START + 6 * MIN, make).map((m) => m[1]), ['dueDay'], 'then the rest');
  for (const audience of [{ focusing: true }, { tucked: true }]) assert.deepEqual(listen(mind().director, START, START + MIN, make, audience).map((m) => m[1]), ['classSoon'], JSON.stringify(audience));
  assert.deepEqual(listen(mind().director, START, START + MIN, make, { busy: true }), [], 'never over somebody reading or typing');
});

test('the words about a class keep up with the clock', () => {
  const cls = { code: 'IT9999', location: '', startsAt: START + 8 * MIN, endsAt: START + HOUR };
  assert.deepEqual(Day.classVars(cls, START), { classCourse: 'IT9999', classLoc: 'room to be announced', classCd: 'in 8 minutes', classStatusLine: 'IT9999 starts in 8 minutes.' });
  assert.equal(Day.classVars(cls, START + 7.5 * MIN).classCd, 'in 1 minute');
  assert.equal(Day.classVars(cls, START + 9 * MIN).classCd, 'now');
});

test('a focus session: he goes quiet, says it is over, and speaks at the start of the break', () => {
  const { director } = mind();
  const heard = [];
  let t = START;
  const go = (ms, pomodoro) => {
    for (const end = t + ms; t < end; t += 5000) {
      director.look(dayAt(t, { pomodoro: { phase: 'focus', ...pomodoro } }));
      const m = director.next(t, { focusing: Boolean(pomodoro.active && pomodoro.phase !== 'short_break') });
      if (m) heard.push(m.id);
    }
  };
  go(10000, {});
  go(MIN, { active: true });
  go(20000, { phase: 'short_break', completedToday: 1 });
  go(MIN, { active: true, phase: 'short_break', completedToday: 1 });
  go(20000, { completedToday: 1 });
  assert.deepEqual(heard, ['focusStart', 'focusEnd', 'breakStart', 'breakEnd']);
});

test('small talk is rare, and every line of a bank is used before one comes round again', () => {
  const { director } = mind();
  const heard = listen(director, START, START + 4 * HOUR, (t) => dayAt(t));
  assert.ok(heard.length >= 2 && heard.length <= 6 && heard.every((m) => m[1] === 'chat'), JSON.stringify(heard));
  const bank = Data.MESSAGE_BANK.chill;
  assert.equal(new Set(bank.map(() => director.draw('chill', bank))).size, bank.length);
});

test('an addon\'s alert is said and stays, its calm lines only join the small talk', () => {
  const signal = (priority) => [{ key: 'demo:one', priority, expression: 'worry', lines: ['The demo addon needs you.'] }];
  const { director } = mind();
  assert.deepEqual(listen(director, START, START + MIN, (t) => dayAt(t, { signals: signal('alert') })).map((m) => m[1]), ['alert']);
  assert.equal(director.keeping().line, '[worry] The demo addon needs you.');
  assert.deepEqual(listen(mind().director, START, START + MIN, (t) => dayAt(t, { signals: signal('calm') })), []);
  const calmDirector = Director.create({ memory: { seen: START - HOUR, said: {} }, random: () => 0.1 });
  calmDirector.look(dayAt(START, { signals: signal('calm') }));
  const chat = calmDirector.next(START + Director.FIRST_CHAT + 5000);
  assert.equal(chat?.line, '[worry] The demo addon needs you.');
});

// ---- the voice on the page ------------------------------------------------------------------------------------------

/** Kip's voice over a page with the timetable card on Today, hidden in its cell, or not there. */
function voice(t, card) {
  for (const rel of ['shared/classSchedule', 'shared/kipReminders', 'shared/kipXp', 'renderer/core/companionStorage', 'renderer/kip/data', 'renderer/kip/levels', 'renderer/kip/day', 'renderer/kip/director']) require(`../../src/${rel}`);
  const seen = { views: [], scrolled: 0, shown: [], ticks: [] };
  const el = { closest: (q) => (card === 'on' && q === '.pk-bento-cell:not(.hidden)' ? {} : null), scrollIntoView: () => { seen.scrolled += 1; } };
  const before = { document: globalThis.document, PolyKitShortcutState: globalThis.PolyKitShortcutState };
  globalThis.document = { getElementById: (id) => (id === 'dash-university-schedule' && card !== 'none' ? el : null) };
  globalThis.PolyKitShortcutState = { binding: (id) => id, label: (id) => id, labelForToken: (token) => token };
  t.after(() => { Object.assign(globalThis, before); globalThis.PolyKitCompanionStorage.reset(); });
  const now = new Date();
  const at = (ms) => { const d = new Date(now.getTime() + ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const state = {
    view: 'tasks', todos: [], tasksLoaded: true, studyHubStats: null, pomodoro: {}, calLayers: { schedule: false },
    classSchedule: { courses: [{ subject: 'IT', courseNumber: '9999', title: 'Synthetic', meetings: [{ beginTime: at(6 * MIN), endTime: at(66 * MIN), locationLabel: 'Room 1', days: [DAY_CODES[now.getDay()]] }] }] },
  };
  const timers = { getTimerScope: () => ({ setInterval: (fn) => seen.ticks.push(fn) }) };
  const { factory } = require('../../src/renderer/features/today/kipVoice');
  const kip = factory({ state, timers, features: { tasks: require('../shared/taskModel').tasksFeature({ state }) }, api: { findNextUniversityClass: () => null, renderDeskCompanionCard() {}, switchView: (id) => { seen.views.push(id); state.view = id; } } });
  kip.setKipStage('card', { visible: () => true, busy: () => false, held: () => '', release() {}, show: (words) => seen.shown.push(words) });
  return { kip, state, seen };
}

test('the class button goes to the timetable on Today, or to today in Calendar when that card was taken off', async (t) => {
  await globalThis.PolyKitCompanionStorage?.hydrate(null);
  for (const [card, view, scrolled] of [['on', 'dashboard', 1], ['hidden', 'calendar', 0], ['none', 'calendar', 0]]) {
    const { kip, state, seen } = voice(t, card);
    kip.kipDo('timetable');
    assert.deepEqual([seen.views, seen.scrolled], [[view], scrolled], card);
    if (view !== 'calendar') continue;
    assert.equal(state.calLayers.schedule, true, 'classes hidden there are switched on, or the day would look empty');
    const d = new Date();
    assert.equal(state.calSelectedDate, `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`);
  }
});

test('his reminder shows with or without the timetable on Today, and its button says where it goes', async (t) => {
  await require('../../src/renderer/core/companionStorage').hydrate(null);
  for (const [card, label] of [['on', 'Timetable'], ['none', 'Calendar']]) {
    const { kip, seen } = voice(t, card);
    await globalThis.PolyKitCompanionStorage.hydrate(null);
    globalThis.PolyKitCompanionStorage.set('ui', { memory: { seen: Date.now() - HOUR, said: {} } });
    if (new Date(Date.now() + 7 * MIN).getDate() !== new Date().getDate()) return t.skip('the class would be tomorrow');
    assert.ok(kip.kipDay().classSoon);
    kip.kipTick();
    assert.equal(seen.shown.length, 1);
    assert.equal(seen.shown[0].stay, true);
    assert.deepEqual(seen.shown[0].buttons.at(-1), [label, 'timetable']);
    globalThis.PolyKitCompanionStorage.reset();
  }
  return undefined;
});

test('nothing is counted or saved before what is stored has loaded', () => {
  const source = read('src/renderer/features/today/kipVoice.js');
  assert.match(source, /if \(!Storage\.isReady\(\)\) return;\n\s+if \(!director\)/, 'he does not think before he remembers');
  const progress = source.slice(source.indexOf('function computeCompanionProgress'), source.indexOf('function noticeLevel'));
  for (const field of ['earned', 'xp', 'level']) assert.ok(progress.indexOf(`Storage.set('${field}'`) > progress.lastIndexOf('if (loaded) {'), field);
});

test('shortcut hints follow live bindings, OS labels, and unbound fallbacks', async (t) => {
  const ShortcutState = require('../../src/renderer/core/shortcutState');
  const { kip, seen } = voice(t, 'on');
  globalThis.PolyKitShortcutState = ShortcutState;
  await globalThis.PolyKitCompanionStorage.hydrate(null);
  globalThis.PolyKitCompanionStorage.set('ui', { memory: { seen: Date.now() - HOUR, said: {} } });
  ShortcutState.apply({ bindings: { ...ShortcutState.defaults } });
  t.after(() => ShortcutState.apply({ bindings: { ...ShortcutState.defaults } }));
  kip.kipTick();

  const sayShortcuts = () => {
    seen.shown.length = 0;
    kip.kipSays('tips', { line: '[curious] {pomodoro} opens the focus timer. {search} finds anything.' });
    return seen.shown[0].text;
  };

  const expectedPomo = ShortcutState.label('study.pomodoro');
  const expectedSearch = ShortcutState.label('nav.spotlight');
  assert.match(expectedPomo, /Shift|⇧/, `expected Shift in study.pomodoro label, got ${expectedPomo}`);
  assert.ok(expectedPomo !== 'Ctrl+P' && expectedPomo !== '⌘P', expectedPomo);
  assert.equal(sayShortcuts(), `${expectedPomo} opens the focus timer. ${expectedSearch} finds anything.`);

  ShortcutState.apply({ bindings: { ...ShortcutState.defaults, 'study.pomodoro': 'Alt+T', 'nav.spotlight': 'Mod+J' } });
  assert.equal(sayShortcuts(), `${ShortcutState.label('study.pomodoro')} opens the focus timer. ${ShortcutState.label('nav.spotlight')} finds anything.`);

  ShortcutState.apply({ bindings: { ...ShortcutState.defaults, 'study.pomodoro': '', 'nav.spotlight': '' } });
  const unbound = sayShortcuts();
  assert.equal(unbound, 'The timer button opens the focus timer. Search finds anything.');
  assert.doesNotMatch(unbound, /Not set/);
});

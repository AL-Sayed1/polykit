'use strict';

// Alternating weeks, term dates and holidays: one place decides whether a class takes place on a date
// (src/shared/classSchedule.js), and Today, Calendar, Kip, alerts, AI widgets and the AI tool all ask it.
process.env.TZ = 'Europe/London'; // has clock changes; set before the first Date
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const CS = require('../../src/shared/classSchedule');
const Reminders = require('../../src/shared/kipReminders');
const Scopes = require('../../src/shared/widgetScopes');
const { createSharedData } = require('../../src/main/sharedData');

const ROOT = path.resolve(__dirname, '../..');
const on = (key, h = 12, m = 0) => { const [y, mo, d] = key.split('-').map(Number); return new Date(y, mo - 1, d, h, m); };
const course = (meeting) => ({ id: 'c1', subject: 'BIO', courseNumber: '101', title: 'Biology', meetings: [{ days: ['MON'], beginTime: '0900', endTime: '1000', room: 'B1', ...meeting }] });
const plan = (extra = {}, meeting = {}) => CS.normalizeClassSchedule({ courses: [course(meeting)], ...extra });
const meets = (s, key) => CS.meetsOn(s, s.courses[0].meetings[0], on(key));

test('an old timetable is saved and read as before', () => {
  const s = plan();
  assert.deepEqual(Object.keys(s), ['term', 'termDescription', 'source', 'cachedAt', 'courses']);
  assert.equal('weeks' in s.courses[0].meetings[0], false);
  assert.equal(CS.weekOf(s, on('2027-01-11')), 0);
  assert.equal(CS.weekLabel(s, on('2027-01-11')), '');
  for (let i = 0; i < 400; i++) {
    const d = new Date(2026, 8, 1 + i, 12);
    assert.equal(CS.meetsOn(s, s.courses[0].meetings[0], d), d.getDay() === 1);
  }
});

test('two and four week cycles go on over New Year and both clock changes', () => {
  const two = plan({ weeks: { count: 2, start: '2026-12-21' } }, { weeks: [1] });
  assert.deepEqual(['2026-12-07', '2026-12-14', '2026-12-21', '2026-12-28', '2027-01-04', '2027-01-11'].map((k) => meets(two, k)), [true, false, true, false, true, false]);
  const four = plan({ weeks: { count: 4, names: ['One', 'Two'], start: '2026-12-21' } }, { weeks: [2, 4] });
  assert.deepEqual(four.weeks.names, ['One', 'Two', 'C', 'D']);
  assert.deepEqual(['2026-12-14', '2026-12-21', '2026-12-28', '2027-01-04', '2027-01-11', '2027-01-18'].map((k) => CS.weekOf(four, on(k))), [4, 1, 2, 3, 4, 1]);
  assert.equal(CS.weekLabel(four, on('2026-12-28')), 'Two');
  assert.equal(CS.weekLabel(four, on('2027-01-04')), 'Week C');
  // The clocks change on 28 March and 31 October 2027. Every hour of a week is in that week.
  const start = CS.normalizeClassSchedule({ weeks: { count: 2, start: '2027-01-03' } });
  for (let i = 0; i < 365; i++) {
    for (const h of [0, 1, 23]) assert.equal(CS.weekOf(start, new Date(2027, 0, 3 + i, h, 30)), (Math.floor(i / 7) % 2) + 1, `day ${i}, ${h}:30`);
  }
});

test('a holiday has no classes, and pauses the weeks only when it says so and covers the week', () => {
  const break_ = { from: '2027-03-22', to: '2027-03-26', name: 'Spring break' };
  const weeks = { count: 2, start: '2027-03-08' };
  const paused = plan({ weeks, holidays: [{ ...break_, pausesWeeks: true }] }, { weeks: [1] });
  const counted = plan({ weeks, holidays: [break_] }, { weeks: [1] });
  const days = ['2027-03-08', '2027-03-15', '2027-03-22', '2027-03-29', '2027-04-05'];
  assert.deepEqual(days.map((k) => meets(paused, k)), [true, false, false, true, false], 'B, break, then A');
  assert.deepEqual(days.map((k) => meets(counted, k)), [true, false, false, false, true]);
  assert.equal(CS.holidayOn(paused, on('2027-03-26', 23, 59)).name, 'Spring break');
  assert.equal(CS.holidayOn(paused, on('2027-03-27', 0, 1)), null);
  const dayOff = plan({ weeks, holidays: [{ from: '2027-03-15', pausesWeeks: true }] }, { weeks: [2] });
  assert.equal(CS.weekOf(dayOff, on('2027-03-22')), 1, 'one day off skips no week');
  // Counting back over a pause: the start may lie after it.
  const later = plan({ weeks: { count: 2, start: '2027-03-29' }, holidays: [{ ...break_, pausesWeeks: true }] });
  assert.equal(CS.weekOf(later, on('2027-03-15')), 2);
});

test('nothing takes place outside the term', () => {
  const s = plan({ termStart: '2027-01-11', termEnd: '2027-05-10' });
  assert.deepEqual(['2027-01-04', '2027-01-11', '2027-05-10', '2027-05-17'].map((k) => meets(s, k)), [false, true, true, false]);
  assert.equal(CS.showsOn(s, s.courses[0].meetings[0], on('2027-01-04')), true, 'but the week can be looked at before it starts');
  assert.equal(CS.nextClassDay(s, on('2026-12-26')).daysAhead, 16);
  assert.equal(CS.nextClassDay(s, on('2027-05-11')), null);
});

test('bad values are dropped, and a class in every week carries no list', () => {
  const s = CS.normalizeClassSchedule({
    termStart: '2027-02-30', termEnd: 'soon', weeks: { count: 9, start: '2027-01-11' },
    holidays: [{ from: '2027-03-22', to: '2027-03-01' }, { from: 'x' }, { from: '2027-01-01', to: '2030-01-01' }, { from: '2027-04-02' }, null],
    courses: [course({ weeks: [1, 2, 3, 4] }), course({ weeks: [3, 1, 1, 7, 'x'] }), course({ weeks: [] })],
  });
  assert.equal('termStart' in s || 'termEnd' in s, false);
  assert.equal(s.weeks.count, 4);
  assert.deepEqual(s.holidays, [{ from: '2027-04-02', to: '2027-04-02', name: 'Holiday', pausesWeeks: false }]);
  assert.deepEqual(s.courses.map((c) => c.meetings[0].weeks), [undefined, [1, 3], undefined]);
  assert.equal(CS.normalizeClassSchedule({ courses: [course({ weeks: [1] })] }).courses[0].meetings[0].weeks, undefined, 'without repeating weeks there is nothing to choose');
  assert.equal(CS.normalizeClassSchedule({ termStart: '2027-05-01', termEnd: '2027-01-01' }).termEnd, undefined);
  assert.equal(CS.normalizeClassSchedule({ holidays: Array.from({ length: 80 }, () => ({ from: '2027-04-02' })) }).holidays.length, 60);
});

test('Kip, class alerts, AI widgets and the next class agree with it', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-m140-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const s = plan({ weeks: { count: 2, start: '2027-01-11' }, holidays: [{ from: '2027-02-08', name: 'Founders' }] }, { weeks: [1] });
  const shared = createSharedData({ store: { getUserDataDir: () => dir } });
  shared.updateSection('schedule', s, { scheduleSource: 'manual' });
  for (const [key, yes, why] of [['2027-01-11', true, 'week A'], ['2027-01-18', false, 'week B'], ['2027-02-08', false, 'a holiday in week A']]) {
    const now = on(key, 8, 55);
    assert.equal(Boolean(Reminders.nextClass(s, now)), yes, `Kip: ${why}`);
    assert.equal(shared.readAlertSnapshot(now).schedule.length, yes ? 1 : 0, `alerts: ${why}`);
    assert.equal(Scopes.buildScope('timetable', { classSchedule: s, now: now.getTime() }).length, yes ? 1 : 0, `widgets: ${why}`);
  }
  assert.equal(CS.nextClassDay(s, on('2027-01-12')).daysAhead, 13);
});

test('what the person set for a term stays when an addon saves the same term again', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-m140-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const shared = createSharedData({ store: { getUserDataDir: () => dir } });
  const mine = plan({ term: '202620', termEnd: '2027-05-10', holidays: [{ from: '2027-02-08', name: 'Founders' }] });
  shared.updateSection('schedule', mine, { scheduleSource: 'manual' });
  const save = (raw) => shared.updateSection('schedule', CS.normalizeClassSchedule({ courses: [course()], ...raw }, { source: 'my-uni' }), { scheduleSource: 'my-uni' });
  save({ term: '202620', termEnd: '2027-05-14' });
  const kept = shared.readSnapshot().schedule;
  assert.equal(kept.holidays[0].name, 'Founders');
  assert.equal(kept.termEnd, '2027-05-14', 'what the addon knows wins');
  save({ term: '202630' });
  assert.equal(shared.readSnapshot().schedule.holidays, undefined, 'another term starts clean');
});

test('the dialog turns "this week is B" into a start, also over a paused week', (t) => {
  t.after(() => { delete globalThis.PolyKitTimetableWeeks; });
  require(path.join(ROOT, 'src/renderer/features/settings/timetableWeeks.js'));
  const { _result, _toDraft, summary, namesOf, movedToWeekStart } = globalThis.PolyKitTimetableWeeks;
  const today = on('2027-03-31');
  const draft = { ..._toDraft({}), on: { weeks: true, term: true, holidays: true }, count: 2, now: 2, names: ['Odd', '', 'C', 'D'], holidays: [{ from: '2027-03-22', to: '2027-03-26', name: ' Break ', pausesWeeks: true }, { from: '', to: '', name: '', pausesWeeks: true }] };
  const { term } = _result(draft, today);
  assert.deepEqual(term.weeks.names, ['Odd', 'B']);
  assert.equal(CS.weekOf(term, today), 2);
  assert.equal(CS.weekOf(term, on('2027-03-17')), 1, 'the paused week is not counted');
  assert.equal(term.holidays.length, 1, 'an empty line is left out');
  assert.match(summary(term, today), /^Week B now · 1 holiday\.$/);
  assert.equal(summary({}), '');
  assert.equal(namesOf(term.weeks, [1, 2]), 'Odd, B');
  assert.equal(namesOf({ names: ['A', 'B', 'C'] }, [1, 3]), 'Weeks A, C');
  assert.match(_result({ ...draft, termStart: '2027-05-01', termEnd: '2027-01-01' }).error, /term ends before/);
  assert.match(_result({ ...draft, holidays: [{ from: '2027-05-02', to: '2027-05-01', name: 'Eid' }] }).error, /Eid ends before/);
  assert.match(_result({ ...draft, holidays: [{ from: '', to: '2027-05-01', name: '' }] }).error, /Holiday 1 needs a first day/);
  assert.match(_result({ ...draft, holidays: [{ from: '2027-01-01', to: '2027-12-31', name: 'Leave' }] }).error, /Leave is too long\. A holiday can last up to 200 days/);
  assert.deepEqual(_toDraft({}).on, { weeks: false, term: false, holidays: false }, 'everything starts closed');
  assert.deepEqual(_toDraft(term).on, { weeks: true, term: false, holidays: true });
  assert.deepEqual(_result({ ...draft, on: { weeks: false, term: false, holidays: false } }, today).term, { term: '', termDescription: '', holidays: [] }, 'and what is switched off is not saved');
  assert.deepEqual(CS.coveredWeeks([{ from: '2027-03-22', to: '2027-03-26' }], '2027-03-21'), [0]);
  assert.deepEqual(CS.coveredWeeks([{ from: '2027-03-25', to: '2027-03-29' }], '2027-03-21'), [], 'a long weekend covers no week');
  const moved = movedToWeekStart({ weeks: { count: 2, names: ['A', 'B'], start: '2027-01-11' } });
  assert.equal(on(moved.weeks.start).getDay(), CS.weekStartIndex());
  assert.ok(Math.abs(on(moved.weeks.start) - on('2027-01-11')) < 4 * 864e5);
});

test('no other file compares a class time with a weekday itself', () => {
  const skip = new Set(['classSchedule.js']);
  const bad = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { if (e.name !== 'vendor') walk(p); continue; }
      if (!e.name.endsWith('.js') || skip.has(e.name)) continue;
      const src = fs.readFileSync(p, 'utf8');
      if (/\b(?:m|meeting)\.days[^\n]*includes\(\s*(?:day|today|dayKey|todayKey|DAY)/.test(src)) bad.push(path.relative(ROOT, p));
    }
  };
  walk(path.join(ROOT, 'src'));
  assert.deepEqual(bad, []);
});

'use strict';
// First day of the week: picked in Settings, else an addon's campus default, else the region's.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const CS = require('../../src/shared/classSchedule');
const { REPO_ROOT } = require('../shared/sourceTree');

function withStorage(fn) {
  const data = new Map();
  globalThis.localStorage = {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k),
  };
  try {
    return fn(data);
  } finally {
    delete globalThis.localStorage;
    CS.setDefaultWeekStart(null);
  }
}

test('the region decides when nothing is picked', () => {
  assert.equal(CS.regionWeekStart('en-US'), 'SUN');
  assert.equal(CS.regionWeekStart('en-GB'), 'MON');
  assert.equal(CS.regionWeekStart('de-DE'), 'MON');
  assert.equal(CS.regionWeekStart('not a locale!'), 'SUN');
  assert.ok(CS.WEEK_STARTS.includes(CS.regionWeekStart()));
});

test('a pick beats the campus default, which beats the region', () => withStorage(() => {
  const region = CS.regionWeekStart();
  assert.equal(CS.getWeekStart(), region);
  assert.equal(CS.getWeekStartChoice(), '');
  CS.setDefaultWeekStart('SUN');
  assert.equal(CS.automaticWeekStart(), 'SUN');
  assert.equal(CS.getWeekStart(), 'SUN');
  assert.equal(CS.setWeekStart('mon'), 'MON');
  assert.equal(CS.getWeekStartChoice(), 'MON');
  assert.equal(CS.getWeekStart(), 'MON');
  assert.equal(CS.setWeekStart('Saturday'), 'SAT');
  assert.equal(CS.setWeekStart('WED'), 'SUN', 'only Sunday, Monday or Saturday; anything else is automatic');
  assert.equal(CS.getWeekStartChoice(), '');
}));

test('weeks are laid out from the first day', () => withStorage(() => {
  assert.deepEqual(CS.orderedDays('MON'), ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN']);
  assert.deepEqual(CS.orderedDays('SAT'), ['SAT', 'SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI']);
  assert.deepEqual(CS.orderedDays('SUN'), CS.DAY_CODES);
  assert.equal(CS.weekStartIndex('MON'), 1);
  // Wednesday 16 Dec 2026.
  const wed = new Date(2026, 11, 16, 15, 30);
  assert.equal(CS.startOfWeek(wed, 'SUN').toDateString(), new Date(2026, 11, 13).toDateString());
  assert.equal(CS.startOfWeek(wed, 'MON').toDateString(), new Date(2026, 11, 14).toDateString());
  assert.equal(CS.startOfWeek(wed, 'SAT').toDateString(), new Date(2026, 11, 12).toDateString());
  const sun = new Date(2026, 11, 13);
  assert.equal(CS.startOfWeek(sun, 'MON').toDateString(), new Date(2026, 11, 7).toDateString(), 'Sunday closes a Monday week');
  assert.equal(CS.startOfWeek(sun, 'SUN').getHours(), 0);
  CS.setWeekStart('MON');
  assert.deepEqual(CS.weekDays(['SAT', 'SUN']), ['MON', 'TUE', 'WED', 'THU', 'FRI']);
  assert.deepEqual(CS.weekDays(['FRI', 'SAT']), ['MON', 'TUE', 'WED', 'THU', 'SUN']);
  CS.setWeekStart('SUN');
  assert.deepEqual(CS.weekDays(['FRI', 'SAT']), ['SUN', 'MON', 'TUE', 'WED', 'THU']);
}));

test('every week view reads the setting instead of assuming Sunday', () => {
  const read = (rel) => fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');
  const calendar = read('src/renderer/features/calendar.js');
  assert.doesNotMatch(calendar, /\['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'\]/);
  assert.match(calendar, /weekStartOf\(firstOfMonth\)/);
  assert.match(calendar, /weekStartOf\(cursor\)/);
  assert.match(read('src/renderer/features/today/widgets/calendarFull.js'), /startOfWeek\?\.\(first\)/);
  assert.match(read('src/renderer/features/today/widgets/timetable.js'), /orderedDays\?\.\(\)/);
  assert.match(read('src/renderer/index.html'), /id="set-week-start"/);
});

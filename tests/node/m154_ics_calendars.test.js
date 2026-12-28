'use strict';

// Calendars other apps make (src/services/icsReader.js): repeating events, time zones, and the .ics PolyKit writes.

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseIcsEvents } = require('../../src/services/icsReader');
const { buildIcsCalendar } = require('../../src/services/outlookCalendar');

const NOW = new Date('2026-12-28T12:00:00Z');
const read = (events, { zones = [], ...opts } = {}) => parseIcsEvents(
  ['BEGIN:VCALENDAR', 'VERSION:2.0', ...zones, ...events.flatMap((lines) => ['BEGIN:VEVENT', ...lines, 'END:VEVENT']), 'END:VCALENDAR'].join('\r\n'),
  { daysAhead: 30, now: NOW, ...opts }
);
const starts = (events, opts) => read(events, opts).map((e) => e.startIso.slice(0, 16));

test('a weekly class that began months ago shows on each of its days, without the dates left out', () => {
  const lecture = ['UID:lecture', 'SUMMARY:Lecture', 'DTSTART:20260907T060000Z', 'DTEND:20260907T073000Z', 'RRULE:FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20270114T235959Z', 'EXDATE:20261230T060000Z'];
  const got = read([lecture]);
  assert.deepEqual(got.map((e) => e.startIso.slice(0, 10)), ['2026-12-28', '2027-01-04', '2027-01-06', '2027-01-11', '2027-01-13']);
  assert.equal(got[0].endIso, '2026-12-28T07:30:00.000Z');
});

test('one date of a series that was moved or cancelled', () => {
  const series = ['UID:s', 'SUMMARY:Seminar', 'DTSTART:20261201T100000Z', 'DURATION:PT1H', 'RRULE:FREQ=WEEKLY'];
  const moved = ['UID:s', 'SUMMARY:Seminar (moved)', 'RECURRENCE-ID:20270105T100000Z', 'DTSTART:20270106T140000Z', 'DURATION:PT2H'];
  const cancelled = ['UID:s', 'SUMMARY:Seminar', 'RECURRENCE-ID:20270112T100000Z', 'DTSTART:20270112T100000Z', 'STATUS:CANCELLED'];
  const got = read([series, moved, cancelled]);
  assert.deepEqual(got.map((e) => `${e.startIso.slice(5, 16)} ${e.title}`), ['12-29T10:00 Seminar', '01-06T14:00 Seminar (moved)', '01-19T10:00 Seminar', '01-26T10:00 Seminar']);
  assert.equal(got[1].endIso, '2027-01-06T16:00:00.000Z');
  assert.deepEqual(starts([['UID:x', 'SUMMARY:Off', 'DTSTART:20270105T100000Z', 'STATUS:CANCELLED']]), []);
});

test('the rules calendars use: counts, every other week, the last Friday, the 31st, and the last working day', () => {
  const rule = (start, text, opts) => starts([['UID:r', 'SUMMARY:R', `DTSTART:${start}`, `RRULE:${text}`]], { daysAhead: 100, ...opts }).map((s) => s.slice(5, 10));
  assert.deepEqual(rule('20261215T080000Z', 'FREQ=DAILY;COUNT=17'), ['12-28', '12-29', '12-30', '12-31'], 'the days before today count');
  assert.deepEqual(rule('20261130T080000Z', 'FREQ=WEEKLY;INTERVAL=2', { daysAhead: 40 }), ['12-28', '01-11', '01-25']);
  assert.deepEqual(rule('20260925T130000Z', 'FREQ=MONTHLY;BYDAY=-1FR'), ['01-29', '02-26', '03-26']);
  assert.deepEqual(rule('20261031T080000Z', 'FREQ=MONTHLY'), ['12-31', '01-31', '03-31']);
  assert.deepEqual(rule('20261130T080000Z', 'FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1'), ['12-31', '01-29', '02-26', '03-31']);
  assert.deepEqual(rule('20200301T080000Z', 'FREQ=YEARLY'), ['03-01']);
});

test('times are the moments they are in the calendar\'s own time zone, summer time included', () => {
  const at = (start, opts) => starts([['UID:z', 'SUMMARY:Z', start]], { daysAhead: 300, ...opts })[0];
  assert.equal(at('DTSTART;TZID=America/New_York:20270104T090000'), '2027-01-04T14:00');
  assert.equal(at('DTSTART;TZID=America/New_York:20270705T090000'), '2027-07-05T13:00');
  assert.equal(at('DTSTART;TZID=/example.org/20260101_1/Asia/Bahrain:20270104T090000'), '2027-01-04T06:00');
  // Outlook: its own zone names, some with a colon, described in the file.
  const zone = (id) => ['BEGIN:VTIMEZONE', `TZID:${id}`,
    'BEGIN:STANDARD', 'DTSTART:16010101T030000', 'TZOFFSETFROM:+0200', 'TZOFFSETTO:+0100', 'RRULE:FREQ=YEARLY;INTERVAL=1;BYDAY=-1SU;BYMONTH=10', 'END:STANDARD',
    'BEGIN:DAYLIGHT', 'DTSTART:16010101T020000', 'TZOFFSETFROM:+0100', 'TZOFFSETTO:+0200', 'RRULE:FREQ=YEARLY;INTERVAL=1;BYDAY=-1SU;BYMONTH=3', 'END:DAYLIGHT', 'END:VTIMEZONE'];
  assert.equal(at('DTSTART;TZID=Romance Standard Time:20270104T090000', { zones: zone('Romance Standard Time') }), '2027-01-04T08:00');
  assert.equal(at('DTSTART;TZID=Romance Standard Time:20270705T090000', { zones: zone('Romance Standard Time') }), '2027-07-05T07:00');
  assert.equal(at('DTSTART;TZID="(UTC+01:00) Paris":20270705T090000', { zones: zone('(UTC+01:00) Paris') }), '2027-07-05T07:00');
  const summer = starts([['UID:c', 'SUMMARY:C', 'DTSTART;TZID=Europe/London:20270322T090000', 'RRULE:FREQ=WEEKLY;COUNT=2']], { daysAhead: 120 });
  assert.deepEqual(summer, ['2027-03-22T09:00', '2027-03-29T08:00'], 'nine in the morning before and after the clocks change');
});

test('all-day events, text with commas and backslashes, and lines nobody expects', () => {
  const [day] = read([['UID:d', 'SUMMARY;LANGUAGE=en:Holiday\\, week 1\\; C:\\\\new', 'DTSTART;VALUE=DATE:20270101', 'DTEND;VALUE=DATE:20270103', 'X-ODD', ':']]);
  assert.equal(day.title, 'Holiday, week 1; C:\\new');
  assert.equal(day.allDay, true);
  assert.deepEqual([day.startIso, day.endIso], [new Date(2027, 0, 1).toISOString(), new Date(2027, 0, 3).toISOString()]);
  assert.deepEqual(parseIcsEvents('BEGIN:VEVENT\nSUMMARY:x\nDTSTART:soon\nEND:VEVENT\nEND:VEVENT'), []);
});

test('a long title in the .ics PolyKit writes keeps its letters and emoji whole', () => {
  const title = `${'واجب '.repeat(20)}${'😀'.repeat(40)}`.trim();
  const ics = buildIcsCalendar([{ title, dueDate: '2027-01-05', dueTime: '10:00' }]);
  const bytes = Buffer.from(ics, 'utf8');
  assert.ok(ics.split('\r\n').every((line) => Buffer.byteLength(line) <= 75));
  assert.equal(parseIcsEvents(bytes.toString('utf8'), { now: NOW })[0].title, title);
});

test('an all-day event is on each of its days, and only events still to come are upcoming', () => {
  const { daysOf, upcoming } = require('../../src/shared/calendarEvents');
  const iso = (...ymd) => new Date(...ymd).toISOString();
  const [from, to] = [new Date(2027, 0, 1).getTime(), new Date(2027, 0, 31, 23, 59).getTime()];
  const holiday = { title: 'Holiday', allDay: true, startIso: iso(2026, 11, 30), endIso: iso(2027, 0, 3) };
  assert.deepEqual(daysOf(holiday, from, to), ['2027-01-01', '2027-01-02']);
  assert.deepEqual(daysOf({ allDay: true, startIso: iso(2027, 0, 5) }, from, to), ['2027-01-05'], 'without an end it is one day');
  assert.deepEqual(daysOf({ allDay: true, startIso: iso(2026, 11, 5), endIso: iso(2026, 11, 6) }, from, to), []);
  assert.deepEqual(daysOf({ startIso: iso(2027, 0, 5, 22), endIso: iso(2027, 0, 6, 2) }, from, to), ['2027-01-05']);
  assert.deepEqual(daysOf({ startIso: 'soon' }, from, to), []);
  const now = new Date(2027, 0, 2, 12).getTime();
  const past = { title: 'Past', startIso: iso(2026, 11, 20, 9), endIso: iso(2026, 11, 20, 10) };
  const running = { title: 'Now', startIso: iso(2027, 0, 2, 11), endIso: iso(2027, 0, 2, 13) };
  const next = { title: 'Next', startIso: iso(2027, 0, 4, 9) };
  const far = { title: 'Far', startIso: iso(2027, 5, 4, 9) };
  assert.deepEqual(upcoming([far, next, past, running, holiday], { now }).map((e) => e.title), ['Holiday', 'Now', 'Next']);
});

test('a holiday that has begun is still read from the feed', () => {
  assert.equal(read([['UID:h', 'SUMMARY:Break', 'DTSTART;VALUE=DATE:20261220', 'DTEND;VALUE=DATE:20270110']]).length, 1);
  assert.equal(read([['UID:h', 'SUMMARY:Over', 'DTSTART;VALUE=DATE:20261201', 'DTEND;VALUE=DATE:20261205']]).length, 0);
});

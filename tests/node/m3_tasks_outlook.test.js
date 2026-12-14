const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createConfigStore } = require('../../src/services/configStore');
const { createTodoStore, sanitizeFeedUrl } = require('../../src/services/todoStore');
const {
  buildIcsCalendar,
  buildOutlookWebComposeUrl,
  buildGoogleCalendarWebComposeUrl,
  parseIcsEvents,
  escapeIcsText,
} = require('../../src/services/outlookCalendar');

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-tasks-test-'));
}

test('todoStore persists pins, CRUD tasks, Outlook .ics settings, and imported calendars in hermetic userData', () => {
  const dir = makeTempDir();
  try {
    const configStore = createConfigStore({ dataDir: dir });
    const todoStore = createTodoStore({ configStore });

    assert.equal(todoStore.getPath(), path.join(dir, 'todos.json'));
    const init = todoStore.getState();
    assert.deepEqual(init.pinnedAssignmentIds, []);
    assert.deepEqual(init.todos, []);
    assert.equal(init.outlook.mode, 'desktop');
    assert.equal(init.outlook.feedIntervalMinutes, 30);
    assert.deepEqual(init.importedCalendars, []);

    const pinOn = todoStore.togglePin(12913);
    assert.equal(pinOn.pinned, true);
    assert.deepEqual(pinOn.pinnedAssignmentIds, [12913]);

    const pinOff = todoStore.togglePin(12913);
    assert.equal(pinOff.pinned, false);
    assert.deepEqual(pinOff.pinnedAssignmentIds, []);

    todoStore.togglePin(555);

    const created = todoStore.createTodo({
      title: 'Finish Lab 5 report',
      dueDate: '2026-12-01',
      dueTime: '18:00',
      courseCode: 'it6011',
      priority: 'high',
      assignmentId: 555,
    });
    assert.equal(created.todo.courseCode, 'IT6011');
    assert.equal(created.todo.priority, 'high');
    assert.equal(created.todo.completed, false);

    const updated = todoStore.updateTodo(created.todo.id, { completed: true });
    assert.equal(updated.todo.completed, true);


    const outRes = todoStore.setOutlookSettings({
      mode: 'web',
      icsFeedUrl: 'webcal://outlook.office365.com/owa/calendar/abc/calendar.ics',
      feedIntervalMinutes: 60,
    });
    assert.equal(outRes.outlook.mode, 'web');
    assert.equal(outRes.outlook.icsFeedUrl, 'https://outlook.office365.com/owa/calendar/abc/calendar.ics');
    assert.equal(outRes.outlook.feedIntervalMinutes, 60);

    const addedCal = todoStore.addImportedCalendar({
      name: 'Semester Exams',
      events: [{ uid: 'e1', title: 'IT6011 Final', startIso: '2026-12-20T09:00:00.000Z' }],
    });
    assert.equal(addedCal.importedCalendars.length, 1);
    assert.equal(addedCal.calendar.name, 'Semester Exams');

    const reloaded = createTodoStore({ configStore }).getState();
    assert.deepEqual(reloaded.pinnedAssignmentIds, [555]);
    assert.equal(reloaded.todos.length, 1);
    assert.equal(reloaded.todos[0].title, 'Finish Lab 5 report');
    assert.equal(reloaded.outlook.mode, 'web');
    assert.equal(reloaded.outlook.feedIntervalMinutes, 60);
    assert.equal(reloaded.importedCalendars.length, 1);

    const afterRemoveCal = todoStore.removeImportedCalendar(addedCal.calendar.id);
    assert.equal(afterRemoveCal.importedCalendars.length, 0);

    // Multi-feed ICS subscriptions CRUD + webcal normalization
    const subAdded = todoStore.addIcsSubscription({
      name: 'Google Personal',
      url: 'webcal://calendar.google.com/calendar/ical/test/basic.ics',
      color: '#58B2BA',
    });
    assert.equal(subAdded.icsSubscriptions.length, 2); // includes migrated outlook.icsFeedUrl
    assert.equal(subAdded.subscription.url, 'https://calendar.google.com/calendar/ical/test/basic.ics');
    assert.equal(subAdded.subscription.enabled, true);

    const subUpdated = todoStore.updateIcsSubscription(subAdded.subscription.id, { enabled: false, name: 'Personal Feed' });
    assert.equal(subUpdated.subscription.enabled, false);
    assert.equal(subUpdated.subscription.name, 'Personal Feed');

    const subRemoved = todoStore.removeIcsSubscription(subAdded.subscription.id);
    assert.equal(subRemoved.icsSubscriptions.length, 1);

    const afterDel = todoStore.deleteTodo(created.todo.id);
    assert.equal(afterDel.todos.length, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('sanitizeFeedUrl rejects non-http protocols', () => {
  assert.equal(sanitizeFeedUrl('file:///etc/passwd'), '');
  assert.equal(sanitizeFeedUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeFeedUrl('webcal://example.com/cal.ics'), 'https://example.com/cal.ics');
});

test('outlookCalendar builds valid RFC 5545 .ics, Outlook Web URL, and parses unfolded & long-horizon VEVENTs', () => {
  assert.equal(escapeIcsText('A, B; C\nD'), 'A\\, B\\; C\\nD');

  const ics = buildIcsCalendar(
    [
      {
        title: 'Sprint 2 Review, Phase 1',
        courseCode: 'IT6012',
        dueDate: '2026-12-05',
        dueTime: '14:30',
        notes: 'Bring architecture slides; check rubric',
        url: 'https://moodle.example.edu/moodle/mod/assign/view.php?id=10',
      },
    ],
    'PolyKit Tasks'
  );

  assert.match(ics, /BEGIN:VCALENDAR/);
  assert.match(ics, /VERSION:2\.0/);
  assert.match(ics, /BEGIN:VEVENT/);
  assert.match(ics, /SUMMARY:\[IT6012\] Sprint 2 Review\\, Phase 1/);
  assert.match(ics, /BEGIN:VALARM/);
  assert.match(ics, /END:VCALENDAR/);

  const webUrl = buildOutlookWebComposeUrl({
    title: 'Submit Lab 5',
    courseCode: 'IT6011',
    dueDate: '2026-12-05',
    dueTime: '23:59',
  });
  assert.ok(webUrl.startsWith('https://outlook.office.com/calendar/0/deeplink/compose?'));
  assert.match(webUrl, /subject=%5BIT6011%5D\+Submit\+Lab\+5/);

  const gcalUrl = buildGoogleCalendarWebComposeUrl({
    title: 'Submit Lab 5',
    courseCode: 'IT6011',
    dueDate: '2026-12-05',
    dueTime: '23:59',
  });
  assert.ok(gcalUrl.startsWith('https://calendar.google.com/calendar/render?'));
  assert.match(gcalUrl, /action=TEMPLATE/);
  assert.match(gcalUrl, /Submit\+Lab\+5/);

  const future = new Date(Date.now() + 90 * 24 * 3600 * 1000);
  const y = future.getUTCFullYear();
  const m = String(future.getUTCMonth() + 1).padStart(2, '0');
  const d = String(future.getUTCDate()).padStart(2, '0');

  const sampleFeed = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'BEGIN:VEVENT',
    'UID:ev-1',
    `DTSTART:${y}${m}${d}T100000Z`,
    `DTEND:${y}${m}${d}T110000Z`,
    'SUMMARY:IT6012 Architecture ',
    ' Meeting',
    'LOCATION:Building 19\\, Room 102',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  assert.equal(parseIcsEvents(sampleFeed, { daysAhead: 30 }).length, 0);
  const parsedLong = parseIcsEvents(sampleFeed, { daysAhead: 365 });
  assert.equal(parsedLong.length, 1);
  assert.equal(parsedLong[0].title, 'IT6012 Architecture Meeting');
  assert.equal(parsedLong[0].location, 'Building 19, Room 102');
});

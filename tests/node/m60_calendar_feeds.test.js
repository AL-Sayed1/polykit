const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-feeds-'));
process.env.POLYKIT_DATA_DIR = dir;
const { createTodoStore } = require('../../src/services/todoStore');
const { createCalendarEvents } = require('../../src/main/ipc/calendarEvents');

const store = createTodoStore({ configStore: { getUserDataDir: () => dir } });
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

test('the old single feed URL joins the subscriptions, even beside others, and stays removable', () => {
  fs.writeFileSync(path.join(dir, 'todos.json'), JSON.stringify({
    outlook: { icsFeedUrl: 'https://calendar.example.test/mine.ics' },
    icsSubscriptions: [{ id: 'sub_a', name: 'Holidays', url: 'https://calendar.example.test/holidays.ics' }],
  }));
  const state = store.getState();
  assert.deepEqual(state.icsSubscriptions.map((s) => s.name), ['Holidays', 'My Calendar']);
  assert.equal(state.outlook.icsFeedUrl, '');
  store.removeIcsSubscription(state.icsSubscriptions[1].id);
  assert.deepEqual(store.getState().icsSubscriptions.map((s) => s.name), ['Holidays']);
});

test('calendar events load: imported files appear and nothing throws', async () => {
  const start = new Date(Date.now() + 86400000).toISOString();
  const todoStore = { getState: () => ({ outlook: {}, icsSubscriptions: [], importedCalendars: [{ id: 'i', name: 'Exams', events: [{ uid: 'e', title: 'Final', startIso: start }] }] }) };
  const res = await createCalendarEvents({ todoStore }).collectUnifiedCalendarEvents();
  assert.equal(res.success, true);
  assert.equal(res.configured, true);
  assert.deepEqual(res.events.map((ev) => ev.title), ['Final']);
});

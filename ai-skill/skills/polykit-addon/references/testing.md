# Testing an addon

`pkaddon test` does two things:

1. **Smoke test.** Loads the addon outside PolyKit and uses everything it registers: opens every view and clicks its buttons, mounts and updates every Today card, opens every Moodle Hub tab, presses every shortcut, asks every calendar layer for a month of items, runs every task action, queries every Spotlight provider, runs the sync hooks, draws every question type in practice, exam and review (typing an answer and pressing its buttons), opens every sign-in method, runs the settings rows and calls every AI tool with sample arguments. Any throw, rejected promise, API misuse or blocked network call is reported with where it happened.
2. **Your tests.** Runs `test/*.test.js` (or `tests/`) with `node --test`, with the environment variable `PKADDON_HARNESS` set to the harness module.

`test/` and `tests/` are never packed.

## The harness

```js
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { loadAddon } = require(process.env.PKADDON_HARNESS);

test('the refresh button shows the greeting', async () => {
  const h = await loadAddon(path.join(__dirname, '..'), { signedIn: true });
  try {
    const page = h.app.view('my-addon');              // the <section> api.views.add returned
    h.app.show('my-addon');                           // runs onShow / lazyLoad
    page.querySelector('[data-action="refresh"]').click();
    await h.settle();                                 // waits for pending promises and invokes
    assert.match(page.querySelector('[data-role="greeting"]').textContent, /Hello/);
    assert.deepStrictEqual(h.problems.filter((p) => p.level === 'error'), []);
  } finally {
    await h.close();
  }
});
```

It is not a browser: there is no layout, CSS or real rendering. `querySelector` (including `[attr="quoted value"]`, `>`, `+`, `~` and `:not(...)`), `classList`, `dataset`, `innerHTML`, `textContent`, events (with bubbling) and `click()` work. For how it looks, use `pkaddon dev` in PolyKit.

To act like a person in a test:

```js
h.app.type(page.querySelector('input[name="goal"]'), 90);   // sets the value (or checked), fires input and change
h.app.fire(page.querySelector('select'), 'change');         // any event, bubbling
await h.settle();
```

In your app code, `new Event('change', { bubbles: true })` and `new CustomEvent(...)` work as in the browser.

### `loadAddon(dir, opts)`

Runs the main module's `activate`, the MCP module's `register`, the app scripts' init and the Kip window scripts, in that order, like PolyKit does.

| opts | Default | Meaning |
| --- | --- | --- |
| `signedIn` | `true` | Whether `api.moodle.signedIn()` is true. |
| `moodle` | sample data | Overrides for Moodle client methods: `{ getCourses: [...] }` (a value) or `{ getCourses: async (...args) => ... }` (a function). Everything else answers from moodle-samples.json. |
| `settings` | `{}` | The addon's saved settings (`api.settings.get`). |
| `secrets` | `{}` | Saved secrets (`api.secrets.get`). |
| `sharedData` | `{}` | shared_data.json sections (`api.sharedData.read`, `opts.sharedData.read()`). |
| `tasks` | four sample tasks | The tasks behind `api.tasks.list()` in app scripts, the main module and `opts.tasks.list()` in the MCP module (one shared list, as in PolyKit). Same shape as PolyKit's: `{ id, title, notes, dueDate: 'YYYY-MM-DD' or '', dueTime: 'HH:MM' or '', courseCode, priority, completed, isExam, assignmentId, createdAt, updatedAt }`. |
| `decks` | two sample decks | The Study Hub decks behind `api.study.decks()` / `deck(id)` in the main module and `opts.study` in the MCP module. Give them in the `deck(id)` shape: `{ id, title, courseCode, description, tags, priority, createdAt, updatedAt, cards: [{ id, type, prompt, answerText, ... }] }`; the summaries are worked out from them. |
| `now` | real time | Sets the clock (a Date, an ISO time or milliseconds): `new Date()` and `Date.now()` in your addon read it, and the Moodle sample data is dated around it. See `h.clock`. |
| `dialogs` | cancel | Answers for `api.electron.dialog`: `{ open: ['/path/file.pdf'] or (options) => [...], save: '/path/out.pdf' or (options) => path, message: 1 or (options) => buttonIndex }`. Without them, open and save dialogs are cancelled and message boxes answer with the first button. Each call is in `h.electronCalls`. |
| `schedule` | `null` | The timetable (`api.schedule.get()`, card `update` data). |
| `polykitTools` | `{ success: true }` | Answers for `opts.polykit.call(name, args)` in the MCP module: `{ polykit_notes_write: { success: true, page: { id: 'pg_1' } } }` (a value) or `{ polykit_notes_write: async (args) => ... }` (a function). PolyKit's own tools never run in the harness; an unanswered call warns and gives `{ success: true }`. Each call is in `h.polykitCalls` as `{ name, args }`. |
| `platform` | this computer | `'win'`, `'mac'` or `'linux'` (affects shortcut keys). |
| `quiet` | `false` | Hide the addon's own `console` output. |

### What `h` has

| Member | What |
| --- | --- |
| `h.invoke(name, ...args)` | Calls a main-module handler exactly like `api.invoke` (structured clone both ways, `{ success: false, message }` for an unknown name or a throw). |
| `h.settle(ms?)` | Waits until pending promises, invokes and timers started by clicks settle. |
| `h.app.view(id)` | The `<section>` of your view. `h.app.show(id)` switches to it, and `h.app.shownView` is the id of the page showing now (`api.views.show` and view shortcuts change it too). |
| `h.app.tab(tabId)` | The panel of your Moodle Hub tab: the id you gave `addTab` (`'files'`). Throws, listing your tabs, when there is none. |
| `h.app.type(el, value)`, `h.app.fire(el, type, init?)` | Type into or tick an input (fires input and change); fire any bubbling event. |
| `h.clock.set(when)`, `h.clock.advance(ms)`, `h.clock.now()` | The clock your addon's `Date` reads (all of its parts). `h.close()` puts the real clock back. Timers are not sped up: call your function again after `advance`. |
| `h.app.question(type, { mode, card?, answer? })` | Draws one card of your question type like the Study Hub does. `type` is the short name or the full id; `mode` is `'practice'`, `'exam'` or `'review'`; `card` adds to a sample card (put your fields in `card.data`); `answer` is the saved exam answer (exam) or `q.userAns` (review). Returns `{ stage, card, answer(), isAnswered(), grade(selfGrade?), revealed, accuracy, progress }`: `answer()` is what your exam render saved in `q.examAnswers`, `isAnswered()` and `grade()` run your hooks on it as PolyKit's Exam Mode would, `revealed` lists each `revealPracticeCard(card, rating)` call as `{ cardId, rating }`, `accuracy` each `recordSessionAccuracy(right)`, and `progress` counts `updateExamProgress()` calls. |
| `h.app.mountWidget(id, data?)` | Mounts a Today card and runs `mount` and `update`. Returns its context (`root`, `config`, …). |
| `h.app.pressShortcut(name)` | Presses one of your manifest shortcuts. |
| `h.app.api` | The app `api` your init received. |
| `h.app.document` | The window's document. |
| `h.app.views`, `widgets`, `tabs`, `layers`, `taskActions`, `spotlight`, `settingsRows`, `themes`, `questionTypes`, `loginProviders`, `helpPages`, `toasts`, `notices`, `status`, `links` | What the addon registered, as given. |
| `h.app.state.todos` | The task list behind `api.tasks.list()`. |
| `h.runSync(force?)` | Runs your `api.sync` hooks like PolyKit's sync. |
| `h.finishFocus()`, `h.endBreak()` | Finishes a focus session (the break that follows has `focusCompleted`), or ends the break. |
| `h.runPomodoroAction(id)` | Presses your Pomodoro action, finishing a focus session first if it is not showing. |
| `h.topbarButtons()`, `h.clickTopbarButton(id)` | Your top bar buttons and their state; a hidden button cannot be clicked. |
| `h.app.stage`, `h.app.kipXp`, `h.app.kipSaid`, `h.app.kipUnlocks`, `h.app.kipChoices` | The open stage, and what the addon did with Kip. |
| `h.main.handlers` | `Map` of handler name to function. `h.main.exports` is the main module's exports. |
| `h.main.settings`, `h.main.secrets` | What the main module saved. |
| `h.mcp.tools` | `Map` of your MCP tools. `await h.mcp.call(name, args)` runs one with PolyKit's strict argument checks (types, enums, `.int()`, `.min()`, `.max()`, unknown names). On success it gives back exactly what your `run` returned (the raw object, before PolyKit turns it into text for the AI). It never rejects: a bad argument or a throw in `run` comes back as `{ isError: true, error: 'message' }`, which is what the AI sees. Assert on that: `assert.equal((await h.mcp.call('x_list', { days: 0 })).isError, true)`. |
| `h.windows.kipPet`, `h.windows.kipPanel` | `{ api, document, kip }` for window scripts (only for windows the manifest lists). |
| `h.emitted` | Every `api.emit(name, payload)` from the main module. |
| `h.notifications`, `h.menuItems`, `h.moodleCalls`, `h.electronCalls`, `h.logs` | What the addon did, for assertions. |
| `h.problems` | `[{ level: 'error' \| 'warning', where, message }]`: every API misuse, throw and rejected promise so far. |
| `await h.smoke()` | The smoke test: `{ ok, steps, problems, newProblems }`. |
| `await h.close()` | Stops timers, calls `deactivate`, deletes the temporary data folder. Always call it. |

Objects made inside app and window scripts (a view's data, `api.tasks.list()` there, a widget context) belong to that window, so `assert.deepStrictEqual` calls them "not reference-equal" even when they look the same. Compare `h.plain(value)`, a plain copy, or use `assert.deepEqual`. Values from `h.invoke`, `h.mcp.call` and the main module are already plain.

`h.dataDir` is the addon's own data folder (`api.dataDir`), and `h.userDataDir` PolyKit's, both temporary.

## Real Moodle answers

The sample answers in moodle-samples.json come from PolyKit's own Moodle client, so your code sees the same shapes as with a real Moodle. To try other data, pass `moodle` overrides to `loadAddon`, or run `pkaddon mock-moodle --data my-data.json` and sign PolyKit in to it.

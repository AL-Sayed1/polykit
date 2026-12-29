// Docs page: the developer guide on working with what the person already has — notes, decks and cards, tasks, review
// history, attachments, imported calendars and the change log. Format: src/shared/helpDocs.js. The API lives in
// src/services/content/, src/main/addonContent.js, src/renderer/core/addonContent.js and src/mcp/addonContent.js.
(function attachHelpPagesAddonContent(pkRoot) {
  'use strict';
  const Docs = pkRoot.PolyKitHelpDocs || require('../../../../shared/helpDocs.js');

  Docs.addPages([
    {
      id: 'addon-content',
      group: 'developers',
      after: 'addon-app-api',
      title: 'Notes, decks and tasks',
      kicker: 'Developer guide',
      icon: 'puzzle',
      summary: 'Read, create, change and remove notes, decks, cards and tasks, follow what changes, and check what is saved.',
      keywords: ['content', 'notes', 'decks', 'cards', 'tasks', 'reviews', 'attachments', 'calendar', 'progress', 'today', 'timetable', 'createAs', 'revision', 'conflict', 'ext', 'changes', 'onChange', 'beforeSave', 'sync'],
      related: ['addon-main-api', 'addon-app-api', 'addon-mcp'],
      sections: [
        {
          id: 'where',
          title: 'Where it is',
          blocks: [
            ['p', 'Main modules have `api.notes`, `api.decks`, `api.cards`, `api.tasks`, `api.progress`, `api.reviews`, `api.attachments`, `api.calendar`, `api.today`, `api.timetable` and `api.changes`. App scripts have the same names; each call goes to PolyKit and returns a promise. MCP modules get them on `opts`. Never open PolyKit\'s data files: they are locked, journalled and can change shape.'],
            ['table', ['What', 'Read', 'Change'], [
              ['Notes and journal', '`notes.tree`, `notes.read`, `notes.journalDays`, `notes.readJournal`', '`notes.create`, `notes.write`, `notes.writeJournal`, `notes.update`, `notes.place`, `notes.remove`, `notes.restore`'],
              ['Decks', '`study.decks`, `decks.read`', '`decks.create`, `decks.update`, `decks.remove`, `decks.restore`'],
              ['Cards', '`cards.read`', '`cards.create`, `cards.update`, `cards.remove`'],
              ['Tasks', '`tasks.list`, `tasks.read`', '`tasks.create`, `tasks.update`, `tasks.remove`'],
              ['How far each card is', '`progress.read`', '`progress.write`'],
              ['Review history', '`reviews.list`', '`reviews.append`'],
              ['Today', '`today.read`, `today.readNote`, `today.widgets`', '`today.write`, `today.writeNote`, `today.removeNote`, `today.writeWidget`, `today.removeWidget`'],
              ['The timetable the person typed', '`timetable.read`', '`timetable.write`'],
              ['Files', '`attachments.read`', '`attachments.add`'],
              ['Imported and subscribed calendars', '`calendar.events`', 'Read only, without events an LMS addon adds. Feeds are as last fetched. Add your own dated things as tasks or a Calendar layer.'],
            ]],
          ],
        },
        {
          id: 'revisions',
          title: 'Revisions and conflicts',
          blocks: [
            ['p', 'Notes have a text `revision`; decks, cards and tasks have a number `rev`. Every change to an existing item asks for the one you read, as `expectedRevision`. If it changed meanwhile, the call throws with `err.code` set to `REVISION_CONFLICT`: read it again, merge, and retry. Nothing is overwritten by accident.'],
            ['code', 'main.js', "const task = api.tasks.read(id);\ntry {\n  await api.tasks.update(id, { completed: true }, { expectedRevision: task.rev });\n} catch (err) {\n  if (err.code !== 'REVISION_CONFLICT') throw err;\n  // read it again and decide\n}"],
            ['p', 'When you change a task or card the person has open in a form, PolyKit shows them both versions to choose from. Removed notes and decks go to the trash for 30 days; removed cards and tasks are gone, with a copy in the change log for 30 days.'],
          ],
        },
        {
          id: 'task-fields',
          title: 'What a task can hold',
          blocks: [
            ['p', 'From PolyKit 4.4.0 a task also has `planDate` (the day to do it, apart from the due date), `reminders`, `links`, `completedAt` and, when it stands for an assignment or quiz, `coursework`. Each is absent when empty, so check before you read one. A reminder is `{ at: "2027-01-20T19:00" }` or `{ daysBefore: 1, time: "18:00" }`, which follows the due date.'],
            ['p', 'Coursework from a provider is listed in Tasks by itself. It becomes a saved task only when the person adds something to it or finishes it, and from then on PolyKit keeps its due date and status in step with the course.'],
            ['p', 'The person may use another account, or another school, on another computer. Give `account()` and `syncedAt()` to `api.coursework.registerProvider`, and a task from there stays as it is instead of following the wrong work.'],
          ],
        },
        {
          id: 'ext',
          title: 'Your own data on their items',
          blocks: [
            ['p', 'Cards, decks, tasks and note pages can carry your data in `ext`: a remote id, a hint, a setting. You write your value only (`ext: { remoteId: 7 }`, up to 64 KB, `null` removes it); reading gives `ext["your-addon-id"]`. It travels in shared decks, note exports and backups, and stays if your addon is removed.'],
            ['warn', 'Anyone who gets a shared deck or note gets its `ext` too. Never put a password, a token or anything private in it.'],
          ],
        },
        {
          id: 'changes',
          title: 'Following changes',
          blocks: [
            ['p', '`api.tasks.onChange(fn)` (and the same on notes, decks, cards and reviews) runs while PolyKit is open, for changes from the person, AI tools and addons alike. For what happened while it was closed, keep a cursor:'],
            ['code', 'main.js', "let cursor = api.data.readJson('cursor.json', null);\nif (!cursor) cursor = api.changes.cursor(); // first run: read everything once\ntry {\n  const page = api.changes.since(cursor, { entities: ['task'] });\n  for (const change of page.changes) handle(change);\n  cursor = page.cursor; // page.more says there is another page\n} catch (err) {\n  if (err.code !== 'CURSOR_EXPIRED') throw err;\n  resyncEverything();\n  cursor = api.changes.cursor();\n}\napi.data.writeJson('cursor.json', cursor);"],
            ['note', 'Each record says who made it (`origin`). Skip your own (`addon:<your id>`), or a two-way sync will chase itself.'],
          ],
        },
        {
          id: 'two-computers',
          title: 'The same item in two places',
          blocks: [
            ['p', 'An addon that keeps two copies of PolyKit alike, or puts an export back, needs an item to be the same item in both. `createAs` makes it under the id it already has:'],
            ['code', 'main.js', "try {\n  await api.tasks.createAs(task.id, task);\n} catch (err) {\n  if (err.code !== 'ID_TAKEN') throw err;\n  // it is here already; err.trashed says it is in the trash (notes.restore, decks.restore)\n}"],
            ['list', [
              '`notes`, `decks`, `cards` and `tasks` have it. `create` gives you a new item with a new id, as always.',
              'Create a notebook before the pages in it, and a widget before a Today layout that shows it.',
              'How far a card is travels by itself: `progress.read` gives it, `progress.write` sets it, and neither touches the card or the history of reviews.',
              'An AI widget you write runs only once the person has approved it on that computer.',
              '`documents` has what the reader keeps (highlights, the page), `exams` the practice exam attempts, `stars` the pinned assignments and `calendars` the imported ones. `notes.materials` lists the files linked to a note.',
            ]],
            ['p', 'Some things are the person\'s rather than one computer\'s. `api.preferences` has the theme, the shortcuts and the choices for study, reminders and pages; what belongs to one computer, such as start at sign-in or AI access, is not in it. `api.kip` has what Kip earned, as a table two computers can join without counting anything twice, and how he looks:'],
            ['code', 'main.js', "const { ready, values } = api.preferences.read(); // null: never changed\nawait api.preferences.write({ 'timer.focus': 50, theme: { base: 'dark', look: '' } });\n\nawait api.kip.write({ earned: tableFromTheOther });"],
            ['note', 'Needs PolyKit 4.4.0: set `"polykit": ">=4.4.0"`.'],
          ],
        },
        {
          id: 'checks',
          title: 'Checking what is saved',
          blocks: [
            ['p', '`beforeSave` runs before a card, deck, task or note is saved. It may change the item and report problems. It may refuse an AI tool\'s or an addon\'s write, never the person\'s own.'],
            ['code', 'main.js', "api.cards.beforeSave({ types: ['flashcard'] }, (card) => {\n  if ((card.prompt || '').length < 8) return { problems: ['The question is very short.'] };\n});"],
            ['list', [
              'Checks have 250 ms each and 1 second together. One that throws or is late is skipped; after 3 failures it is off until PolyKit restarts.',
              'Note text the person types is checked, never changed.',
              'Imports, cards made from note text, bulk changes and the stand-alone MCP server save first. PolyKit checks those afterwards while it is open, and only shows the problems.',
              'A change record says `checked: true` only when the checks saw it first. If it matters, check the others yourself when you read them.',
            ]],
          ],
        },
        {
          id: 'backups',
          title: 'Backups',
          blocks: [
            ['p', 'Before an addon\'s first change of the day, PolyKit keeps a copy of notes, decks, tasks, Today and the timetable in its data folder under `backups/auto`, newest five. The person restores one from Settings → Data like any backup.'],
            ['p', '`api.backup.create()` writes such a content-only backup (no passwords or sign-ins) into your `api.dataDir`, so your addon can put it where you sync. `api.backup.stage(file)` opens PolyKit\'s restore sheet for a file in `api.dataDir`: the person decides, and it applies at the next start.'],
            ['p', 'Before your addon replaces much at once, `api.backup.saveAll()` keeps a copy of everything but the addons themselves, settings and what addons saved included, and answers its `id`. `api.backup.restoreAll(id)` offers the person to go back to it.'],
          ],
        },
        {
          id: 'ai',
          title: 'AI tools and this data',
          blocks: [
            ['warn', 'PolyKit\'s own AI tools open a note or a deck only by the id the person shares. **Your** AI tools can read and change every note, deck and task, so expose only what your tool needs and say so in its description.'],
            ['p', 'What a tool may do follows its annotations: a read-only tool can only read, writing needs `annotations.WRITE_ANNOTATIONS`, and removing needs `annotations.DESTRUCTIVE_WRITE_ANNOTATIONS`.'],
          ],
        },
      ],
    },
    {
      id: 'addon-extend',
      group: 'developers',
      after: 'addon-places',
      title: 'Notes, menus, files and links',
      kicker: 'Developer guide',
      icon: 'puzzle',
      summary: 'Draw inside notes, ask Study Hub cards, add to menus and question types, import and export files, preview file types, and open polykit:// links.',
      keywords: ['quiz', 'game', 'review', 'block', 'chart', 'action', 'menu', 'suggestion', 'editor', 'question', 'import', 'export', 'viewer', 'navigate', 'deep link', 'polykit://', 'example'],
      related: ['addon-places', 'addon-content', 'addon-app-api'],
      sections: [
        {
          id: 'blocks',
          title: 'Something drawn inside a note',
          blocks: [
            ['p', 'A note stays plain Markdown. Your block is a code block named after your addon; you draw it on screen and, if you like, on paper. Without your addon the person still sees the text.'],
            ['code', 'app.js', "api.content.addBlock({\n  lang: 'chart',\n  label: 'Bar chart',\n  template: 'Monday: 3\\nTuesday: 5',\n  render(el, source) { el.textContent = source; },\n  print(source) { return [{ kind: 'code', title: 'Chart', text: source }]; },\n});"],
            ['p', '`editor.addSuggestion` adds a typing menu to notes. `editor.addExtension` hands you PolyKit\'s editor library and is **unstable**: it may change in any release, and it cannot add new kinds of text, which saving as Markdown would lose.'],
          ],
        },
        {
          id: 'actions',
          title: 'Menus',
          blocks: [
            ['p', '`api.content.addAction` adds an entry to the menus of notes, notebooks, decks, questions, tasks and selected note text. Your `run` gets the kind, the ids and, for a selection, the words and where they are on screen. Read and change the things through the content API.'],
            ['p', '`api.navigate.open({ kind, id, anchor })` goes to a note, day, notebook, deck, card, task or page, and resolves to `false` when it is not there.'],
          ],
        },
        {
          id: 'ask-something',
          title: 'Small panels and questions',
          blocks: [
            ['p', '`api.ui.popover` opens a small panel under a button, a card or selected words. PolyKit keeps it inside the window and closes it on Escape or a press elsewhere, and a second press on the same button closes it too.'],
            ['code', 'app.js', "api.content.addAction({\n  id: 'look-up',\n  label: 'Look up',\n  on: ['selection'],\n  run({ text, at }) {\n    const panel = api.ui.popover({ anchor: at, label: 'Meaning', html: '<p class=\"my-word\"></p>' });\n    panel.root.querySelector('.my-word').textContent = meaningOf(text);\n  },\n});\n\n// Under your own button on top of the window\nconst sounds = api.topbar.addButton({ id: 'sounds', label: 'Sounds', text: 'Sounds', onClick: () => api.ui.popover({ anchor: sounds.element, label: 'Sounds', html }) });"],
            ['p', '`api.ui.sheet` opens a sheet over the page and gives back the `value` of the button pressed, or `null` when the person closed it. A `value` function runs first, and keeps the sheet open by returning `undefined`.'],
            ['code', 'app.js', "const name = await api.ui.sheet({\n  title: 'New board',\n  html: '<input class=\"input my-board-name\" aria-label=\"Name\">',\n  buttons: [\n    { label: 'Cancel', value: null },\n    { label: 'Create', primary: true, value: () => document.querySelector('.my-board-name').value.trim() || undefined },\n  ],\n});\nif (name) createBoard(name);"],
            ['note', '`api.ui.popover` needs PolyKit 4.4: set `"polykit": ">=4.4.0"`, or check that it exists.'],
          ],
        },
        {
          id: 'documents',
          title: 'Opening course files',
          blocks: [
            ['p', '`api.documents.open(file)` opens a PDF, Word, PowerPoint, OpenDocument or text file in PolyKit\'s document reader. People can search it, highlight it and cite it in their notes, and it stays readable when the course is gone.'],
            ['code', 'app.js', "const file = { name: 'Week 3.pptx', fileurl: 'https://portal.example.edu/files/42', courseId: '7' };\nif (api.documents?.canOpen(file)) await api.documents.open(file);\nelse openMyOwnPreview(file);"],
            ['p', 'The file comes through the source you registered with `api.fileSources.register`, so sign-in, the offline copy and the download limits are taken care of. The `?.` keeps your addon working on versions before 4.1.'],
          ],
        },
        {
          id: 'questions',
          title: 'Adding to PolyKit\'s question types',
          blocks: [
            ['p', '`api.study.extendType(\'flashcard\', …)` adds a panel under the question, fields in the editor saved in the card\'s `ext`, and blocks on paper. Grading and what PolyKit draws stay as they are. For a new kind of question, use `registerQuestionType`.'],
          ],
        },
        {
          id: 'ask',
          title: 'Asking cards in your own page',
          blocks: [
            ['p', 'A game, a focus page or a warm-up can ask the person\'s own cards. PolyKit\'s scheduler says which card is next, PolyKit\'s question panel asks it, and PolyKit saves the review. Your addon gets the result.'],
            ['code', 'app.js', "async function ask({ deckId, cardId }) {\n  const rated = Promise.withResolvers();\n  const panel = await api.study.mountQuestion(host, { deckId, cardId, onRated: rated.resolve });\n  panel.focus();\n  const result = await rated.promise;  // { score, tag, marking, rating, … }\n  panel.close();\n  return result;\n}\n\nconst { cards } = await api.study.queue({ limit: 10 });\nfor (const card of cards) lightRoom(await ask(card));"],
            ['facts', [
              ['score', '0 to 1. Blanks, rows, zones and steps count one by one, and wrong picks take away from right ones.'],
              ['tag', 'What went wrong: `skipped`, `missed`, `partly`, `order`, or `scale` for the right digits with the wrong power of ten. `typo` is one letter off, when the person says it was a typo.'],
              ['marking', '`self` means only the person could judge it, as with flashcards and essays. Do not reward it more than an answer PolyKit marked.'],
            ]],
            ['list', [
              'Ask the cards in the order you get them. Letting people skip the hard ones undoes the scheduling.',
              'Leave reading and writing free of clocks. Let time pass in your page only between questions.',
              '`api.study.queue` keeps to the daily limits. With `due: false` it gives every card, for practice when nothing is due.',
            ]],
            ['note', 'Needs PolyKit 4.3.1: set `"polykit": ">=4.3.1"`, or check that `api.study.mountQuestion` exists.'],
          ],
        },
        {
          id: 'files',
          title: 'Import, export and preview',
          blocks: [
            ['p', 'In the main module, `api.content.addImporter` and `addExporter` add entries to the Import and Export menus of decks and notes. PolyKit shows the file dialogs, so your addon sees only the file the person chose, up to 100 MB.'],
            ['p', '`api.views.addViewer` (app) shows file types PolyKit has no preview for.'],
          ],
        },
        {
          id: 'links',
          title: 'polykit:// links',
          blocks: [
            ['facts', [
              ['polykit://open/deck/<id>', 'Goes there. Also page, journal, notebook, card (#card id), task and view.'],
              ['polykit://addon/<your id>/<path>?q=', 'Runs your `api.links.handle` after the person agrees.'],
            ]],
            ['warn', 'Anyone can put such a link on a web page. Treat `path` and `query` as untrusted text, and ask before doing anything that cannot be undone.'],
          ],
        },
        {
          id: 'two-computers',
          title: 'Your data on a second computer',
          blocks: [
            ['p', 'People can carry what your addon saves to their other computers, for example with PolyKit Sync. You need to do nothing: your data folder, `api.settings` and `api.storage` are copied as they are, and saved sign-ins (`api.secrets`) never are.'],
            ['list', [
              'What belongs to a sign-in, such as the site a token is for, goes in `api.secrets` beside it. Then signing in elsewhere cannot mix them up.',
              'What you can fetch again, such as a course list or grades, goes in `api.cache`. It stays on its computer, so two accounts never mix, and nothing is sent around for no reason.',
              'Expect a path, a program or a device you saved to be missing on another computer.',
              'Files you only need for a moment belong in the system\'s temp folder, not in your data folder.',
              'A computer with an older version of your addon waits for its update before it takes data that a newer version saved.',
            ]],
            ['p', 'New data goes in place while your addon is stopped, or when the window next loads, which PolyKit also does while it is closed to the tray. To take it in at once, say when it suits you:'],
            ['code', 'main.js', "api.data.onArrive(() => {\n  if (playing) return false;        // not now, try again later\n  return () => { save = api.data.readJson('save.json', null); };\n});"],
            ['p', 'What only your page scripts keep (`api.storage`) is there at once when they say that they hear of it: `api.storage.onArrive((keys) => draw())`. Read a value again before you change it, instead of keeping it in a variable.'],
            ['p', 'Before you open something that goes on from a save, ask for the newest one. PolyKit waits a moment for it and goes on without when there is no internet: `await api.data.newest()`. While your stage (`api.stage`) is open, nothing is brought unless your `onArrive` takes it, and it is sent on as soon as you close it.'],
            ['p', '**When both computers changed the same thing**, one version leads and the person is asked. Say how to join them and nobody has to choose. Put a `join.js` beside your `addon.json`:'],
            ['code', 'join.js', "// base: the last version both had, or null when nobody knows it\nexports.storage = {\n  best: ({ older, newer }) => ({ ...older, ...newer, score: Math.max(older.score, newer.score) }),\n  lastGame: 'newer',   // the newer one, without a question\n};\nexports.files = {\n  'save.json': ({ base, older, newer }) => (base\n    ? { ...newer, coins: Math.max(0, older.coins + newer.coins - base.coins) }\n    : { ...newer, coins: Math.max(older.coins, newer.coins) }), // never count twice\n  'options.json': 'keys', // key by key; only for keys that do not depend on each other\n};\nexports.about = { files: { 'save.json': (save) => `level ${save.level}` } }; // for a question, if there is one"],
            ['list', [
              'A join gets copies, gives its answer at once and does nothing else: no files, no clock, no dice. The same versions must give the same answer on every computer.',
              'It has 5 seconds, in a thread of its own, also while your addon is switched off. One that throws, is late or gives something of another kind counts as not said.',
              'Without a base add nothing up, or the same coins count twice: take the higher number.',
              'Data that is not JSON cannot be joined.',
            ]],
          ],
        },
        {
          id: 'other-addons',
          title: 'Which addons are here',
          blocks: [
            ['p', 'An addon that sets up a second computer the same way can see which addons are installed, and lead the person to the ones that are missing. In the main module:'],
            ['code', 'main.js', "for (const { id, repository, on } of api.addons.installed()) remember(id, repository, on);\n\n// On the other computer\nconst newest = await api.addons.find('my-addon', repository); // null: none runs on this PolyKit yet\nif (newest) api.addons.show('my-addon', repository);"],
            ['p', 'For several at once, ask in an app script. PolyKit shows them with a tick each, names any repository it would add, and gets what the person leaves ticked:'],
            ['code', 'app.js', "const done = await api.addons.get([{ id: 'my-addon', name: 'My Addon', repository }], { reason: 'You use these on your other computer.' });\n// { 'my-addon': 'ready' }, or restart, have, failed, left"],
            ['p', 'To have saved data in place before one starts for the first time, use `api.addons.beforeFirstStart(async (id) => { await api.addons.putData(id, …); })` in the main module.'],
            ['p', '`show` only opens the Addon Store there. The person decides what is installed, and no addon can install, switch or remove another by itself. Your settings, data and sign-ins stay yours: this gives nobody a look at them.'],
            ['note', 'Needs PolyKit 4.4: set `"polykit": ">=4.4.0"`, or check that `api.addons` exists.'],
          ],
        },
        {
          id: 'others',
          title: 'Working with other addons',
          blocks: [
            ['p', 'Addons offer things to each other as named **capabilities**. Yours must still work when the other one is not installed, so ask with `when`: it runs for every addon that provides the name, whether that one started before yours or after.'],
            ['code', 'app.js', "api.capabilities.when('myuni.records', (records) => {\n  records.register({ id: 'my-source', load });\n});"],
            ['p', 'To offer something yourself, call `api.capabilities.provide` while your addon starts, and say what you offer in `addon.json`. People who build on it, and their AI, can then find it without reading your code.'],
            ['code', 'addon.json', "\"provides\": [\n  {\n    \"name\": \"myuni.records\",\n    \"in\": \"app\",\n    \"version\": \"1\",\n    \"summary\": \"Adds sources to the records page.\",\n    \"members\": { \"register(source)\": \"Adds a { id, load() } source.\" }\n  }\n]"],
            ['list', [
              '`node pkaddon.js installed` lists what the addons on this computer offer.',
              '`pkaddon check` warns when `get` or `list` asks for a name none of them declares, and about a member a provider does not declare. `when` may wait for an addon that is not installed.',
              '`pkaddon test` runs with no other addon, and fails if you declare something you do not provide. In your own tests, pass a stand-in: `loadAddon(dir, { capabilities: { \'myuni.records\': fake } })`.',
            ]],
          ],
        },
        {
          id: 'examples',
          title: 'Examples to read',
          blocks: [
            ['p', 'PolyKit\'s source has three small addons in `examples/addons`: **task-sync-folder** (two-way sync with revisions and the change log), **chart-block** (a note block, a typing menu and a selection action) and **csv-deck-import** (an importer, extra flashcard fields and a save check).'],
          ],
        },
      ],
    },
  ]);
})(typeof window !== 'undefined' ? window : globalThis);

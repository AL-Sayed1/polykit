// Docs pages: the developer guide's pages on fitting an addon into PolyKit (shortcuts, settings, themes, help,
// question types), the places it can add to (Moodle Hub, Calendar, Tasks, Today), Moodle data and the Kip windows.
// Format: src/shared/helpDocs.js. The API lives in src/renderer/core/addons.js, src/main/addonHost.js and
// src/renderer/boot/addonWindow.js.
(function attachHelpPagesAddonHooks(pkRoot) {
  'use strict';
  const Docs = pkRoot.PolyKitHelpDocs || require('../../../../shared/helpDocs.js');
  const { SETTINGS_PLACES } = pkRoot.PolyKitProjectMeta || require('../../../../shared/projectMeta.js');

  Docs.addPages([
    {
      "id": "addon-fit",
      "group": "developers",
      "after": "addon-mcp",
      "title": "Fitting into PolyKit",
      "kicker": "Developer guide",
      "icon": "puzzle",
      "summary": "What an addon adds should feel built in. Shortcuts land in the Shortcuts list, settings sit in PolyKit's own sections, help pages sit next to the features they explain, and question types work in every part of the Study Hub.",
      "keywords": [
        "shortcuts",
        "keys",
        "conflict",
        "settings",
        "theme",
        "appearance",
        "help",
        "show me",
        "question type",
        "study hub",
        "grading",
        "integrate"
      ],
      "related": [
        "addon-app-api",
        "addon-places",
        "addon-lms-data",
        "addon-windows"
      ],
      "sections": [
        {
          "id": "rule",
          "title": "The rule",
          "blocks": [
            [
              "p",
              "Everything an addon adds goes where a person would look for the built-in version, and follows the same rules. Nothing an addon adds can quietly replace something else. When two things want the same place, PolyKit keeps the first, leaves the second out and says so under the addon in the Addon Store, on **Installed**."
            ],
            [
              "table",
              [
                "You add",
                "Where it shows",
                "What PolyKit checks"
              ],
              [
                [
                  "Shortcuts",
                  "Settings → **Shortcuts**, Help → Keyboard shortcuts, view tooltips",
                  "Keys never shared with another action"
                ],
                [
                  "Settings",
                  "Rows inside PolyKit's own Settings sections, or cards",
                  "Only real sections"
                ],
                [
                  "A theme",
                  "Settings → **Appearance**, next to Light and Dark",
                  "Comes back to PolyKit's theme when the addon is gone"
                ],
                [
                  "Help pages",
                  "Next to the page you name, in search, with Show me buttons",
                  "Unique ids, working links"
                ],
                [
                  "Question types",
                  "The card editor, practice, Exam Mode, grading, quiz import and MCP (`polykit_study_decks`)",
                  "Names are `<addon id>:<name>`; declared in `addon.json` `questionTypes`"
                ],
                [
                  "Coursework Hub tabs, Calendar layers, Task buttons, Study surfaces, Today cards",
                  "See [[addon-places]]",
                  "Their own ids, the same order and hiding rules"
                ],
                [
                  "LMS data, remote files, coursework providers and alerts",
                  "See [[addon-lms-data]]",
                  "Generic hooks for any LMS addon"
                ]
              ]
            ]
          ]
        },
        {
          "id": "together",
          "title": "How addons fit together",
          "blocks": [
            [
              "p",
              "Anyone can write an addon, and a person may run several at once. These rules keep them from getting in each other's way, without any addon needing to know the others exist."
            ],
            [
              "table",
              [
                "Question",
                "How PolyKit answers it"
              ],
              [
                [
                  "Can an addon change PolyKit?",
                  "It adds: pages, cards, buttons, settings, tools. The person arranges and hides what they see. Where PolyKit offers a choice, such as a theme or a sign-in method, an addon adds an option and the person picks it. An addon never hides or rewrites something it did not add."
                ],
                [
                  "Two addons want the same thing",
                  "The first one loaded keeps it, the second is left out, and the Addon Store says so under it, on **Installed**. That holds for shortcut keys, ids, stat cards they replace, file sources and question parsers. Capabilities support multiple providers side-by-side (`api.capabilities.list(name)`)."
                ],
                [
                  "The class timetable",
                  "There is one. The person types it in Settings, or one addon fills it in with `api.sharedData.update('schedule', …)`. Another addon's timetable is never replaced (the call returns `false`), and a typed one is kept aside and comes back when the addon clears its timetable or is removed."
                ],
                [
                  "Sign-in",
                  "PolyKit has none of its own. Each LMS or campus addon owns its sign-in and shows its own card under Settings → **Accounts**."
                ],
                [
                  "Private data",
                  "`api.settings`, `api.secrets`, `api.dataDir`, `api.storage` and your AI tools' `data` are yours alone, and all of it goes when your addon is removed."
                ],
                [
                  "Shared data",
                  "Your `<your id>:<name>` sections in `shared_data.json` can be read by every addon and AI tool, and written only by you. Read another addon's section if it helps, but work without it: it may not be installed."
                ],
                [
                  "Depending on another addon",
                  "Addons stand alone: there are no dependencies between them, and one addon cannot call another's handlers or AI tools. Another addon may offer something as a capability: use it with `api.capabilities.when` if it is there, and work without it. See [[addon-extend]]."
                ]
              ]
            ]
          ]
        },
        {
          "id": "shortcuts",
          "title": "Shortcuts",
          "blocks": [
            [
              "p",
              "List your shortcuts in `addon.json`, not in your own key handler. They then show up in Settings → **Shortcuts** and in Help, a person can change or clear them, and PolyKit makes sure no two actions share keys."
            ],
            [
              "code",
              "addon.json",
              "{\n  \"shortcuts\": [\n    { \"name\": \"open-grades\", \"label\": \"Open Grades\", \"keys\": \"Mod+Shift+G\", \"view\": \"myuni-grades\", \"after\": \"view.calendar\" },\n    { \"name\": \"refresh\", \"label\": \"Refresh attendance\", \"description\": \"Fetches the latest numbers\",\n      \"keys\": { \"win\": \"Alt+Shift+R\", \"mac\": \"Mod+Alt+R\" } }\n  ]\n}"
            ],
            [
              "p",
              "A shortcut with `view` opens that page. It is listed with the built-in page shortcuts under **Navigation**, after the one `after` names (or after the last of them), and the page's View menu item shows its keys. Other shortcuts are grouped under your addon's name; run your own code when their keys are pressed:"
            ],
            [
              "code",
              "app.js",
              "api.shortcuts.on('refresh', () => api.invoke('attendance:refresh'));\napi.shortcuts.label('refresh');   // the keys as this person sees them, or 'Not set'"
            ],
            [
              "table",
              [
                "Situation",
                "What happens"
              ],
              [
                [
                  "Your default keys are free",
                  "They are used."
                ],
                [
                  "Another action already has them",
                  "Your shortcut starts with no keys and a note in Settings → Addons names the action that has them. The person can pick other keys."
                ],
                [
                  "The person rebinds yours",
                  "Their choice is kept, even while the addon is off."
                ]
              ]
            ],
            [
              "p",
              "Up to 30 shortcuts. Names are lower-case letters, digits and dashes. Keys use the same format as Settings, where `Mod` is each platform's main modifier key."
            ]
          ]
        },
        {
          "id": "settings",
          "title": "Settings and themes",
          "blocks": [
            [
              "p",
              "Put a setting where its built-in neighbours are. `addRow` draws a row exactly like PolyKit's: title and description on the left, your controls on the right."
            ],
            [
              "code",
              "app.js",
              "const row = api.settings.addRow({\n  section: 'calendar',\n  title: 'Show exam rooms',\n  description: 'Adds the room to exams on the Calendar.',\n  html: '<input type=\"checkbox\" class=\"toggle-switch\" id=\"myuni-rooms\" aria-label=\"Show exam rooms\" />',\n});\nrow.querySelector('#myuni-rooms').addEventListener('change', (e) => api.invoke('settings:rooms', e.target.checked));"
            ],
            [
              "p",
              "Sections are `accounts`, `calendar`, `appearance`, `general`, `notifications`, `study`, `data`, `about` and `addons`. For a bigger block, `api.settings.addSection({ title, html, section, position })` adds a whole card, `api.settings.reveal(card)` opens Settings at that card, and `api.settings.onShow(fn)` runs whenever Settings opens."
            ],
            [
              "p",
              "Rows and cards go to the end of the section unless you say where: `position: 'start'` puts a card first, and `before` or `after` puts a card or a row right beside one of PolyKit's, by its name."
            ],
            [
              "code",
              "app.js",
              "api.settings.addSection({ section: 'calendar', after: 'calendar.timetable', title: 'Room maps', html });\napi.settings.addRow({ section: 'data', before: 'data.reset', title: 'Backup Drive', html });"
            ],
            [
              "p",
              "That is a wish, so your addon never breaks on it: when PolyKit has nothing by that name, the part goes to the end of its section and the console says so. When several addons pick the same spot, they stand in the order of their addon ids, the same after every start. PolyKit's own cards and rows cannot be moved or hidden."
            ],
            [
              "table",
              ["Name", "What it is"],
              Object.entries(SETTINGS_PLACES).map(([name, what]) => [`\`${name}\``, what])
            ],
            [
              "p",
              "Is there more to set than one card holds? `api.settings.addPage()` gives your addon an entry of its own in the list of Settings and returns the page. Fill it with rows and cards by giving them `section: 'own'`. The pages of all addons stand together at the end of the list, under **From your addons**, sorted by name, so the list stays easy to read however many there are."
            ],
            [
              "code",
              "app.js",
              "const page = api.settings.addPage({ title: 'Backup Drive' }); // your addon's name when you leave the title out\napi.settings.addRow({ section: 'own', title: 'Every night', html: '<input type=\"checkbox\" class=\"toggle-switch\" aria-label=\"Every night\" />' });\n// api.settings.reveal(page) opens it."
            ],
            [
              "p",
              "If what you do in `onShow` fails, PolyKit says so in one line on your page or card, and the rest of Settings carries on."
            ],
            [
              "p",
              "A theme becomes a card in Settings → **Appearance**. It reaches every PolyKit window, the desktop Kip included. When your addon is removed, people who used it go back to PolyKit's own theme."
            ],
            [
              "code",
              "app.js",
              "const themeId = api.themes.register({\n  id: 'harbour',\n  label: 'Harbour',\n  base: 'dark',\n  vars: { '--accent': '#3fb6a8', '--bg-canvas': '#0e1a1f', '--bg-surface': '#14242b' },\n  swatch: { background: '#0e1a1f', text: '#3fb6a8' },\n});\n// api.themes.use(themeId) switches to it, api.themes.use(null) goes back."
            ],
            [
              "note",
              "Only CSS variables (names that start with `--`) are kept, and values cannot load anything from outside."
            ]
          ]
        },
        {
          "id": "help",
          "title": "Help pages",
          "blocks": [
            [
              "p",
              "Help pages use the same format as PolyKit's own (`src/shared/helpDocs.js`). They go under **Addons** unless you place them. `after` or `before` puts a page right next to one of PolyKit's, in that page's group, so it reads as part of the docs."
            ],
            [
              "code",
              "app.js",
              "api.help.addPages([{\n  id: 'myuni-grades', after: 'offline-vault',\n  title: 'Grades', icon: 'chart', summary: 'Your transcript and GPA from the student portal.',\n  sections: [{ id: 'open', title: 'Open your grades', blocks: [\n    ['p', 'Grades are under {ui:Grades} in the sidebar.'],\n    ['showme', 'myuni:grades-btn', 'Show me'],\n  ] }],\n}]);\n\n// A Show me button: opens the view and points at the control.\napi.help.addShowMe('grades-btn', { view: 'myuni-grades', selector: '#myuni-grades-refresh', label: 'Refresh' });\n\n// Extra sections on a page that is already there (yours or PolyKit's).\napi.help.addSections('tasks', [{ id: 'myuni-export', title: 'Send a task to the portal', blocks: [['p', '…']] }]);"
            ],
            [
              "p",
              "Page and section ids must be new, so start them with your addon id. Show me ids are always `<addon id>:<name>`. Open any page (such as a setup or token guide) from your own UI with `api.help.open(pageId, sectionId?)`. Your pages are searchable and your shortcuts appear on the Keyboard shortcuts page by themselves."
            ]
          ]
        },
        {
          "id": "questions",
          "title": "Question types",
          "blocks": [
            [
              "p",
              "A question type you add works everywhere the built-in ones do: the card editor's type list (under **From addons**), practice, Exam Mode and its grading, review, quiz import from an LMS, and PolyKit's MCP server (`polykit_study_decks` and `polykit_schema_guide`). Declare each type's `name`, `label`, `description`, `fields` schema (every variable in `card.data`) and an `example` under `questionTypes` in `addon.json` so AI assistants can create cards natively. Cards keep your fields in `card.data` (up to 512 KB as JSON)."
            ],
            [
              "code",
              "addon.json",
              "\"questionTypes\": [{\n  \"name\": \"map-pin\",\n  \"label\": \"Map pin\",\n  \"description\": \"Identify a location by name on a map.\",\n  \"fields\": {\n    \"place\": { \"type\": \"string\", \"required\": true, \"description\": \"Canonical place name.\" }\n  },\n  \"example\": { \"prompt\": \"Which capital sits on the Thames?\", \"data\": { \"place\": \"London\" } }\n}]"
            ],
            [
              "code",
              "app.js",
              "const type = api.study.registerQuestionType({\n  name: 'map-pin',\n  label: 'Map pin',\n  // q.mode is 'practice', 'exam' or 'review'. Draw all three.\n  render(q, { esc, checkTextMatch }) {\n    const place = q.card.data.place || '';\n    if (q.isReview) {\n      q.stage.innerHTML = `${q.headerHtml}<p>Your answer: ${esc(q.userAns || 'none')}</p>`;\n      return true;\n    }\n    q.stage.innerHTML = `${q.headerHtml}<input class=\"input\" placeholder=\"Which place?\" />\n      ${q.isPractice ? '<button type=\"button\" class=\"btn btn-primary btn-sm\">Check</button>' : ''}`;\n    const input = q.stage.querySelector('input');\n    if (q.isExam) {\n      input.value = q.examAnswers.get(q.card.id) || '';\n      input.addEventListener('input', () => {\n        q.examAnswers.set(q.card.id, input.value);   // a Map: PolyKit hands this value to isAnswered and grade\n        q.updateExamProgress();\n      });\n      return true;\n    }\n    // Practice: check it yourself, then let the person rate the card.\n    q.stage.querySelector('button').addEventListener('click', () => {\n      const right = checkTextMatch(input.value, [place]);\n      q.helpers.recordSessionAccuracy?.(right);\n      q.helpers.revealPracticeCard?.(q.card, right ? 3 : 1);\n    });\n    return true;\n  },\n  isAnswered: (card, answer) => String(answer || '').trim() !== '',\n  grade: (card, answer) => ({\n    kind: String(answer || '').trim().toLowerCase() === String(card.data.place || '').toLowerCase() ? 'correct' : 'wrong',\n    userText: String(answer || ''),\n    correctText: card.data.place,\n  }),\n  editor: {\n    render: (host) => { host.innerHTML = '<input class=\"input\" id=\"myuni-place\" placeholder=\"Place\" />'; },\n    populate: (card) => { document.getElementById('myuni-place').value = card?.data?.place || ''; },\n    collect: (card) => {\n      const place = document.getElementById('myuni-place').value.trim();\n      return place ? { ...card, data: { place } } : { error: 'Add a place.' };\n    },\n  },\n});   // 'myuni:map-pin'"
            ],
            [
              "p",
              "In Exam Mode, save the answer in `q.examAnswers` (a Map) and PolyKit passes it to `isAnswered` and `grade`. `grade` returns `correct`, `wrong` or `ungraded` right away; if it throws, the card is left ungraded instead of breaking the exam. Without `isAnswered` and `grade`, PolyKit treats your type like a flashcard. In practice PolyKit never calls `grade`: check the answer yourself and call `q.helpers.revealPracticeCard` so the person can rate the card."
            ],
            [
              "p",
              "A printed deck or note (**Export > PDF document**) shows your type through `print(card)`, which returns `{ blocks, answer }`: the question, then its entry in the answer key. Blocks are `text`, `note`, `lines` (`count`), `options` (`items` of `mark` and `text`), `rows`, `bank` (`title`, `items`), `code` (`title`, `text`), `drawing` (an `svg` string, shown as a picture on white paper, so put its `<style>` inside it) and `picture` (a `data:image` `src`, with `zones` in percent; a zone with `w` and `h` covers that part). Without `print`, the card prints as a flashcard. One card may draw up to 6 MB, so keep drawings small."
            ],
            [
              "p",
              "A card may carry `weight`, its marks in Exam Mode (1 unless set). PolyKit scores the exam by marks and keeps any weight an LMS importer supplies, so a type and its parser need to do nothing."
            ],
            [
              "p",
              "To bring your type in from LMS quizzes or question banks, register a parser in your main module for the source format and question type name. Returning `null` hands the question back to the importer."
            ],
            [
              "code",
              "main.js",
              "api.study.registerQuestionParser('moodle', 'pmatchjme', (ctx) => ({\n  type: api.study.typeId('map-pin'),\n  prompt: ctx.basePrompt,\n  answerText: ctx.rightAnswerRaw || '',\n  data: { place: ctx.rightAnswerRaw || '' },\n}));"
            ]
          ]
        }
      ]
    },
    {
      "id": "addon-places",
      "group": "developers",
      "after": "addon-fit",
      "title": "Hub, Calendar, Tasks, Study and Today",
      "kicker": "Developer guide",
      "icon": "grid",
      "summary": "Add a tab to the active Coursework Hub, inject action buttons into Study Hub surfaces, add a layer to the Calendar, a button on every task, a card, figure or Up Next button on Today, your own kind of alert, a stage over the whole window, something to do in a Pomodoro break, or rewards and XP for Kip.",
      "keywords": [
        "moodle hub",
        "tab",
        "calendar",
        "layer",
        "tasks",
        "task button",
        "today",
        "widget",
        "card",
        "stat cards",
        "up next",
        "notifications",
        "alerts",
        "stage",
        "full screen",
        "game",
        "pomodoro",
        "break",
        "kip",
        "xp",
        "rewards"
      ],
      "related": [
        "addon-fit",
        "addon-lms-data",
        "addon-app-api"
      ],
      "sections": [
        {
          "id": "surfaces",
          "title": "Buttons on PolyKit's pages",
          "blocks": [
            [
              "p",
              "`api.surfaces.addAction` puts a button of yours beside PolyKit's own. `run` gets nothing: read what you need with the api."
            ],
            [
              "code",
              "app.js",
              "api.surfaces.addAction({\n  surface: 'tasks.toolbar',\n  id: 'print-week',\n  label: 'Print week',\n  run: () => printWeek(api.tasks.list()),\n});"
            ],
            [
              "facts",
              [
                [
                  "tasks.toolbar",
                  "On top of Tasks, beside Add task. (PolyKit 4.4)"
                ],
                [
                  "dashboard.toolbar",
                  "On top of Today, beside Customize. (PolyKit 4.4)"
                ],
                [
                  "study.sidebar.create",
                  "Under Create in the Study Hub sidebar."
                ],
                [
                  "study.ribbon.study",
                  "The Study tab of the ribbon."
                ],
                [
                  "study.overview.empty",
                  "Study Hub, while there is nothing in it."
                ],
                [
                  "study.decks.empty",
                  "The decks list, while there are none."
                ]
              ]
            ],
            [
              "p",
              "The toolbars have room for three. When addons bring more, the first two show, in `order`, and a menu holds the rest. For something people need on every page, use `api.topbar.addButton`."
            ]
          ]
        },
        {
          "id": "moodle-tabs",
          "title": "Coursework Hub tabs",
          "blocks": [
            [
              "p",
              "In PolyKit 4.0+, the Coursework Hub is provided by whichever LMS addon owns the `coursework-hub` capability. Add tabs with `api.hub.addTab(...)` and switch to them with `api.hub.show(tab)`:"
            ],
            [
              "p",
              "An LMS addon provides `coursework-hub` as `{ label, isConnected(), showTab(tab), hasTab(tab) }`. With several signed in, PolyKit asks which one to open and lists them by `label`; `hasTab` (optional) says which tabs a hub can show."
            ],
            [
              "code",
              "app.js",
              "const panel = api.hub.addTab({\n  id: 'files',\n  label: 'Private files',\n  after: 'inbox',            // or any hub tab, or leave out for the end\n  html: '<div class=\"card\" id=\"myuni-files\"></div>',\n  onShow: (panel) => loadFiles(panel),\n});\napi.hub.show('files');  // opens the Coursework Hub that shows your tab"
            ]
          ]
        },
        {
          "id": "calendar",
          "title": "Calendar layers",
          "blocks": [
            [
              "p",
              "A layer gets its own pill next to Tasks, Class Timetable, course deadlines and ICS Subscriptions, and can be switched off like they can. `items` runs each time the Calendar draws."
            ],
            [
              "code",
              "app.js",
              "api.calendar.addLayer({\n  id: 'exams',\n  label: 'Exams',\n  color: 'var(--accent)',\n  items: (start, end) => myExams\n    .filter((e) => e.date >= start && e.date <= end)\n    .map((e) => ({ title: e.course, start: e.date, location: e.room, view: 'myuni-exams' })),\n});\n// After your data changes: api.calendar.refresh()"
            ],
            [
              "p",
              "An item needs `title` and `start` (a Date, an ISO time, or `YYYY-MM-DD` for all day). It can add `end`, `allDay`, `sub`, `location`, an `https://` `url`, `view` for an Open button, and `coursework: { kind, id }` when it is one of your own coursework provider's assignments or quizzes: Open then calls that provider's `openItem`. `completed: true` strikes out work that is done. Items without a title or a real date are skipped."
            ]
          ]
        },
        {
          "id": "tasks",
          "title": "Tasks",
          "blocks": [
            [
              "p",
              "A task action is an entry in the menu of each task. `when` decides which tasks get it, and `run` gets a copy of the task."
            ],
            [
              "code",
              "app.js",
              "api.tasks.addAction({\n  id: 'portal',\n  label: 'To portal',\n  title: 'Adds this task to the student portal planner',\n  when: (task) => !task.completed,\n  run: (task) => api.invoke('planner:add', task),\n});"
            ],
            [
              "p",
              "If `run` throws, PolyKit shows the error as a short message and nothing else changes. `api.tasks.list()` gives copies of all tasks."
            ],
            [
              "p",
              "Assignments and quizzes from your coursework provider are in Tasks, the Calendar and Quick Tasks by themselves, follow a moved due date and are finished when handed in. Do not copy them. To let the person plan one from your own page, open its task: `api.tasks.open({ kind: 'assignments', id: 42 })` shows it beside the page, with its day, reminders, checklist, notes and links. It returns `false` when there is none. (PolyKit 4.4.0)"
            ]
          ]
        },
        {
          "id": "today",
          "title": "Cards on Today",
          "blocks": [
            [
              "p",
              "Today cards use the same registry as PolyKit's own, so they can be added, moved, resized and removed in **Customize** like any other. See the example in [[addon-app-api]]. With `autoAdd`, the card is placed on Today the first time your addon runs; leave `autoAdd` off (shelf-only) for LMS-specific widgets such as **Moodle Quick Chat** or **Canvas Grades / Inbox / Planner**, and pass `formerIds` when migrating a saved card id. `autoAdd: { x, y, shareWith: 'quick-tasks' }` slides your card into the top of that card's space, wherever the person put it, or into the first free spot when that card has no room to share. A card is always drawn at the size it was given, so an empty one says what will be there. `category` and `preview` pick the card's shelf group and the little picture on its shelf tile."
            ],
            [
              "code",
              "app.js",
              "api.widgets.register({\n  id: 'myuni-exams', title: 'Exams', defaultSize: { w: 4, h: 6 },\n  category: 'schedule',                       // overview, schedule, coursework, focus or tools\n  preview: [[8, 12, 70, 6, 1], [8, 28, 50, 6, 0]], // boxes: x, y, w, h on a 96 x 52 canvas, accent 0 or 1\n  html: '<div class=\"card\" id=\"myuni-exams\"></div>',\n}, { autoAdd: { x: 8, y: 5, shareWith: 'quick-tasks' } });\n\n// Expose a read-only data scope to AI widgets (personal by default, requires user approval):\napi.widgets.registerScope({\n  name: 'exams', label: 'Upcoming Exams', read: () => myExams,\n});"
            ],
            [
              "p",
              "Smaller places on Today are yours too. A figure in the **Stat Cards** row shows after PolyKit's own. A button on **Up Next** shows under the next class and opens a page or runs your function. Stat Cards starts on the shelf, so your figures show once the person adds it."
            ],
            [
              "code",
              "app.js",
              "api.widgets.addStat({\n  id: 'labs', label: 'Labs this week',\n  value: ({ schedule }) => schedule ? String(schedule.courses.filter((c) => /lab/i.test(c.title)).length) : '',\n});\napi.widgets.addStat({ id: 'gpa', label: 'GPA', value: () => myGpa?.toFixed(2) });  // nothing shows a dash\n\napi.widgets.addUpNextAction({ id: 'room', label: 'Room map', view: 'myuni-map' });\napi.widgets.addUpNextAction({ id: 'notes', label: 'Notes', run: (cls) => openNotesFor(cls.code) });"
            ]
          ]
        },
        {
          "id": "notifications",
          "title": "Your own alerts",
          "blocks": [
            [
              "p",
              "List the kinds of alerts your addon sends in addon.json `notifications`. Each one gets a switch in **Settings → Notifications**, right next to Classes and Tasks, and the person decides. Then send from your main script with a `category`."
            ],
            [
              "code",
              "addon.json",
              "\"notifications\": [\n  { \"id\": \"fees\", \"label\": \"Fee reminders\", \"description\": \"A day before a payment is due\" },\n  { \"id\": \"grades\", \"label\": \"New grades\", \"default\": false }\n]"
            ],
            [
              "code",
              "main.js",
              "// once: PolyKit shows each key a single time, even after a restart.\nconst shown = api.notify('Fee due tomorrow', 'Spring tuition: pay by 5 PM.', {\n  category: 'fees',\n  once: `fees:${invoice.id}`,\n});\n// shown is false when the switch (or PolyKit's own Desktop alerts) is off, or the key was used."
            ],
            [
              "p",
              "A `category` that isn't in addon.json throws, so a typo can't slip past the person's switch. Every addon notification—with or without a category—obeys PolyKit's master **Desktop alerts** switch."
            ]
          ]
        },
        {
          "id": "stage",
          "title": "The stage: the whole window",
          "blocks": [
            [
              "p",
              "For something that wants the whole window, such as a game, a focus mode or a slideshow, open a **stage**. It lies over a dimmed page, or fills the screen and puts the window in full screen. Only one is open at a time. While it is open PolyKit's keyboard shortcuts wait, so your keys never open a page underneath it, and focus goes back where it was when it closes."
            ],
            [
              "code",
              "app.js",
              "const stage = api.stage.open({\n  label: 'Breathing exercise',\n  html: '<div class=\"myaddon-breathe\"><button type=\"button\" id=\"myaddon-done\">Done</button></div>',\n  fullScreen: api.storage.get('fullScreen', true),\n  // Escape or a click beside it: return false to keep it open (a game would pause instead).\n  onDismiss: () => !running,\n  onClose: (reason) => stopTimers(),\n  onFullScreenChange: (on) => api.storage.set('fullScreen', on),\n});\nstage.element.querySelector('#myaddon-done').addEventListener('click', () => stage.close());\nstage.setFullScreen(false); // back to a layer over the page"
            ],
            [
              "p",
              "The stage has no frame of its own: style your markup with your own classes, and use `.pk-stage.is-full-screen` (or `stage.isFullScreen()`) for the full-screen look. When the person leaves full screen with the system's own key, `onFullScreenChange(false)` tells you. Disabling or removing the addon closes it."
            ]
          ]
        },
        {
          "id": "pomodoro",
          "title": "Pomodoro breaks",
          "blocks": [
            [
              "p",
              "Read the Pomodoro timer, hear when it changes, and offer something to do in a break that a finished focus session earned: a game, a stretch, a breathing exercise. A skipped focus session earns no break."
            ],
            [
              "code",
              "app.js",
              "api.pomodoro.addAction({\n  id: 'stretch',\n  label: 'Stretch With Kip',   // on buttons\n  title: 'A two-minute stretch routine',\n  when: (timer) => timer.phase !== 'focus' && timer.focusCompleted,  // leave out to show in every break\n  run: () => openStretches(),\n});\n\napi.pomodoro.onChange((now, before) => {\n  if (before.phase !== 'focus' && now.phase === 'focus') endStretchesSoon(); // the break is over\n});\nconst { phase, remainingSec, focusCompleted } = api.pomodoro.state();"
            ],
            [
              "p",
              "Every addon's actions show in the Pomodoro sheet and on Today's Pomodoro card while `when(timer)` says so; without `when`, in every break. `focusCompleted` is true in a break that follows a finished (not skipped) focus session. For a button in the top bar as well, add one with `api.topbar.addButton` and show it from `onChange` (see [[addon-places#topbar]])."
            ]
          ]
        },
        {
          "id": "topbar",
          "title": "Buttons in the top bar",
          "blocks": [
            [
              "p",
              "Add your own buttons to the top bar, beside Search, Pomodoro and Sync. They are the same size as the built-in buttons and have the same hover card, with your title, your shortcut's keys and a line on what the button does."
            ],
            [
              "code",
              "app.js",
              "const STRETCH_ICON = '<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\"><circle cx=\"12\" cy=\"5\" r=\"2\"/><path d=\"M12 7v7m-5-4 5 2 5-2M9 21l3-7 3 7\"/></svg>';\nconst stretch = api.topbar.addButton({\n  id: 'stretch',\n  label: 'Stretch With Kip',         // the hover card's title and what screen readers say\n  text: 'Stretch',                   // a word beside the icon (leave out for an icon-only button)\n  description: 'A two-minute stretch for your break.',\n  icon: STRETCH_ICON,\n  tone: 'green',                     // 'neutral' (like Sync), 'accent' or 'green'\n  after: 'pomodoro',                 // 'search', 'pomodoro' or 'sync' (the default)\n  shortcut: 'stretch',               // optional: one of your addon.json shortcuts, shown in the hover card\n  hidden: true,                      // you decide when it shows\n  onClick: () => openStretches(),\n});\n\n// Show it while a break that follows a finished focus session is on.\nconst sync = (now) => stretch.setHidden(!now.focusCompleted);\nsync(api.pomodoro.state());\napi.pomodoro.onChange(sync);\n// stretch.update({ text: 'Again' }) changes what it shows; stretch.remove() takes it away."
            ],
            [
              "p",
              "Does your button show how something is going? Leave out `text` and use only an icon: it then looks like the Sync button beside it. Keep the state in `description`, which shows on hover and on keyboard focus and is read out by screen readers, and add a `badge` for what should be seen at a glance: `'busy'` is a small turning ring, `'attention'` an exclamation mark, and `''` takes it off."
            ],
            [
              "code",
              "app.js",
              "const cloud = api.topbar.addButton({ id: 'cloud', label: 'Backup Drive', description: 'Saved 2 minutes ago.', icon: CLOUD, onClick: openBackup });\ncloud.update({ badge: 'busy', description: 'Saving…' });\ncloud.update({ badge: 'attention', description: 'Your drive is full.' });\ncloud.update({ badge: '', description: 'Saved just now.' });"
            ],
            [
              "p",
              "A button goes right after the control `after` names; several after the same control keep the order they were added in. PolyKit never shows, hides or moves your button on its own: you choose when it shows with `setHidden`. In a narrow window it drops its text and keeps its icon, and it goes before the built-in controls do. Disabling or removing the addon removes its buttons."
            ]
          ]
        },
        {
          "id": "kip",
          "title": "Kip: level, looks, XP and rewards",
          "blocks": [
            [
              "p",
              "Your addon can read Kip's level and looks, draw him at his desk, give him XP for real effort, make him say something, list rewards on the Levels shelf of his wardrobe, add a choice to it, and give him things to wear and to put in his room."
            ],
            [
              "code",
              "app.js",
              "const { level } = api.kip.progress();             // { level, rankTitle, xp, levelXp, nextLevelXp }\nconst look = api.kip.appearance();                  // { phosphorTheme, accessories, windowScene, shell, place, tape }\ndocument.getElementById('myaddon-kip').innerHTML = api.kip.sceneSvg({ mood: 'pomodoro_done', vibe: 'lofi' }); // a drawing of Kip at his desk\n\napi.kip.addUnlocks([\n  { id: 'hard-mode', level: 6, name: 'Hard Stretches', description: 'A tougher routine for your breaks.' },\n]);\nconst hardUnlocked = () => api.kip.progress().level >= 6;\n\napi.kip.addChoice({\n  id: 'mat', tab: 'studio', title: 'Stretch Mat',  // 'studio' is the Room shelf, 'wardrobe' is Wear\n  options: [\n    { id: 'plain', label: 'Plain Mat' },\n    { id: 'gold', label: 'Gold Mat', level: 10, line: 'Fancy. My stretches feel richer already.' },\n  ],\n  value: () => api.storage.get('mat', 'plain'),\n  choose: (id) => api.storage.set('mat', id),\n});\n\n// After a finished routine:\napi.kip.awardXp(20, { reason: 'Stretch routine' });  // 1 to 1000; a level-up celebrates on Today\napi.kip.say('Nice stretch. Back to it!');"
            ],
            [
              "p",
              "XP from your addon counts toward Kip's level like PolyKit's own and is removed with the addon. Rewards are listed with Kip's own in level order; unlock what they name yourself with `kip.progress().level`."
            ],
            [
              "p",
              "`api.kip.addCosmetics` puts things into his wardrobe beside his own: he tries them on there, new ones wait as presents, and what he wears is on him on the desktop too. Give each a `spot`: `head`, `ears` and `face` are worn, `desk` and `garland` go into his room on Today. In each spot he has one at a time."
            ],
            [
              "code",
              "app.js",
              "const sprig = {\n  width: 7, height: 6,\n  colors: { k: '#170d0a', g: '#8ccf63', d: '#4c8a44' },   // one character for each colour; \".\" is an empty pixel\n  frames: [\n    '.kk.kk.\\nkggkggk\\nkgdkdgk\\n.kdddk.\\n..kdk..\\n..kdk..',\n    'kk..kk.\\nggkkggk\\nkgdkdgk\\n.kdddk.\\n..kdk..\\n..kdk..',\n  ],\n  ms: 700,                                                 // how long each frame stays\n};\nconst cosmetics = api.kip.addCosmetics([\n  { id: 'sprig', spot: 'head', name: 'Sprig', description: 'It grew while you rested.', line: 'I am a plant now.',\n    picture: sprig, unlock: { hint: 'Finish a stretch.', when: () => api.storage.get('stretched', false) } },\n  { id: 'pot', spot: 'desk', name: 'Potted Sprig', label: 'Water the sprig', puff: 'heart',\n    picture: sprig, unlock: { level: 4 }, onPress: () => api.kip.say('It likes you.') },\n]);\n// cosmetics.update('pot', { name: 'Taller Sprig', picture: taller }) changes one; cosmetics.remove() takes them all back."
            ],
            [
              "p",
              "A picture is data, so there is no drawing code to write and nothing to load: rows of colour keys, painted by PolyKit pixel for pixel like the rest of Kip. The largest are 80 x 44 for `head`, 112 x 60 for `ears`, 54 x 40 for `face`, 48 x 48 for `desk` and 100 x 28 for `garland`, with up to 32 colours and 24 frames. `loop`, `night` and `pressed` name the frames to play all day, from 10 pm to 6 am, and for a moment after a press. With less motion, only the first frame of each shows."
            ],
            [
              "p",
              "Without `unlock` a piece is his at once. A `level` lists it with his own rewards, and a `hint` shows as a secret until `when()` returns true; PolyKit asks again whenever his card on Today is drawn. When the addon is off, Kip takes its things off and remembers them, so never change an `id`."
            ]
          ]
        }
      ]
    },
    {
      "id": "addon-lms-data",
      "group": "developers",
      "after": "addon-places",
      "title": "LMS & coursework data",
      "kicker": "Developer guide",
      "icon": "bridge",
      "summary": "PolyKit 4.0+ is LMS-agnostic. Connect any LMS or campus platform using generic extension hooks: coursework providers, remote file sources, header rules, alert sources, quiz importers, accounts, Spotlight scopes and capabilities.",
      "keywords": [
        "lms",
        "moodle",
        "canvas",
        "coursework",
        "fileSources",
        "remote files",
        "offline vault",
        "accounts",
        "import source",
        "notifier",
        "header rule",
        "capabilities",
        "spotlight scope"
      ],
      "related": [
        "addon-main-api",
        "addon-places",
        "addon-login",
        "addon-mcp"
      ],
      "sections": [
        {
          "id": "connection",
          "title": "Main-process LMS hooks",
          "blocks": [
            [
              "p",
              "PolyKit has no LMS client of its own: every LMS is an addon. Build any LMS integration using these general-purpose main-process hooks:"
            ],
            [
              "table",
              [
                "Member",
                "What it does"
              ],
              [
                [
                  "`api.fileSources.register(def)` / `.list()`",
                  "Registers a remote file source (`buildDownloadRequest`, optional `listCourses`, `listCourseFiles`, `fetchDataUrl`, `matchesUrl`, `normalizeUrl`, `allowedOrigin`) powering Offline Vault, Download Manager and linked note materials."
                ],
                [
                  "`api.net.addHeaderRule({ urls, isActive?, setHeaders })`",
                  "Adds request headers (such as `Referer`) for matching URL patterns. Pass `isActive()` so multiple LMS addons only apply rules while connected."
                ],
                [
                  "`api.downloads.*`",
                  "Confined course-file downloads through `DownloadManager`: `available()`, `offlineVaultAvailable()`, `toAssetUrl(path)`, `fetchToCache(opts)`, `downloadToPath(opts)` and `saveWithDialog(opts)`."
                ],
                [
                  "`api.html.parse(html)` / `.parseFragment(html)`",
                  "Parses HTML with PolyKit's bundled cheerio (`parseFragment` avoids wrapping snippets in `<html>`/`<body>`)."
                ],
                [
                  "`api.notifier.addSource({ id, check })`",
                  "Lets PolyKit ask for alerts every 15 to 45 minutes: return `[{ key, title, body?, onClick? }]`. `id` is one of your manifest `notifications`. For an exact time, keep your own timer and call `api.notify`."
                ],
                [
                  "`api.study.addImportSource(def)`",
                  "Registers a quiz/assessment importer (`id`, `importSelection`, optional `listCourses`, `listAssessments`)."
                ],
                [
                  "`api.decks.importCards(spec)`",
                  "Saves imported questions: adds cards to a deck (by `deckId`, or by `title` and `courseCode`), leaving out questions it already has and never removing a card. Returns `{ deck, added, updated, skippedDuplicates, total }`. Picture data URLs are stored for you."
                ],
                [
                  "`data-offline-sync=\"<course id>\"` on a button",
                  "While `window.polykit.vault.syncCourse` downloads that course, PolyKit fills the button with green and shows the percentage, even if the page is drawn again after navigating away. Use the same course id you pass to `syncCourse`."
                ],
                [
                  "`api.study.registerQuestionParser(format, qtype, fn)`",
                  "Parses an LMS-specific question type into a Study Hub card. The addon that imports that format looks it up with `.getQuestionParser(format, qtype)` and uses your card."
                ],
                [
                  "`api.capabilities.provide(name, impl)` / `.get(name)` / `.list()`",
                  "Shares an implementation with other addons (for example `coursework-hub`)."
                ],
                [
                  "`api.log.redact(secret)`",
                  "Scrubs a token or password from PolyKit logs."
                ]
              ]
            ],
            [
              "note",
              "Keep tokens and passwords in `api.secrets`, call `api.log.redact(token)`, and only send writes back to an LMS when the person pressed a button that clearly asks for it."
            ]
          ]
        },
        {
          "id": "providers",
          "title": "App-side LMS hooks",
          "blocks": [
            [
              "p",
              "In your app script, register the UI and data surfaces that connect your LMS to Today, Calendar, Settings, Spotlight, Study Hub and campus addons:"
            ],
            [
              "table",
              [
                "Member",
                "What it does"
              ],
              [
                [
                  "`api.coursework.registerProvider(def)` / `.list(kind, ctx)` / `.providers()`",
                  "Feeds normalized `courses`, `assignments`, `assessments`, `grades`, `announcements`, `updates`, `teachers`, `materials`, `messages` and `quizzes` into PolyKit. An assignment or quiz whose `status` is `submitted` or `graded` leaves the lists of what is still due."
                ],
                [
                  "`api.accounts.register(def)` / `.list()`",
                  "Adds an account card under Settings → **Accounts** with connect and sign-out actions. Optional `getUser()` populates the sidebar Account card name, initials and Today greeting."
                ],
                [
                  "`api.hub.addTab(def)` / `.show(tab)`",
                  "Adds a tab to whichever addon provides the `coursework-hub` capability."
                ],
                [
                  "`api.surfaces.addAction(def)` / `.list()`",
                  "Puts a button on top of Tasks or Today, or in the Study Hub. See [[addon-places#surfaces]]."
                ],
                [
                  "`api.study.addImportSource(def)`",
                  "Adds an import option inside Study Hub."
                ],
                [
                  "`api.spotlight.addScope(def)` / `.addCourseProvider(fn)` / `.open(query)`",
                  "Adds Spotlight search scopes (e.g. `course`, `assign`, `quiz`) and course results, and opens Spotlight with a search typed in."
                ],
                [
                  "`api.capabilities.provide(name, impl)` / `.get(name)` / `.list(name)`",
                  "Publishes or consumes renderer capabilities such as `coursework-hub` across coexisting LMS addons."
                ],
                [
                  "`api.ui.sheet(opts)` / `api.ui.popover(opts)` / `api.ui.confirmSubmission(opts)` / `api.ui.openDocumentViewer(opts)` / `api.ui.wireSplitSidebar(opts)`",
                  "Opens sheets, small panels under a button or selected words, guarded submission confirmations and sanitized document viewers, or wires the shared resizable split sidebar (`syncGroup`)."
                ]
              ]
            ],
            [
              "code",
              "app.js",
              "api.coursework.registerProvider({\n  id: 'my-lms',\n  label: 'My LMS',\n  capabilities: ['courses', 'assignments', 'quizzes', 'grades'],\n  getData: (kind) => cache[kind] || [],\n  openItem: () => api.views.show('my-lms'),\n  // Whose work it is and how new, so tasks stay right on two computers (PolyKit 4.4.0)\n  account: () => (auth.authenticated ? { site: auth.baseUrl, user: auth.userId } : null),\n  syncedAt: () => cache.syncedAt,\n});\n\napi.accounts.register({\n  id: 'my-lms',\n  label: 'My LMS',\n  isConnected: () => Boolean(auth.authenticated),\n  openConnect: () => openConnectSheet(),\n  signOut: () => api.invoke('logout'),\n});"
            ]
          ]
        }
      ]
    },
    {
      "id": "addon-windows",
      "group": "developers",
      "after": "addon-lms-data",
      "title": "Kip windows",
      "kicker": "Developer guide",
      "icon": "kip",
      "summary": "PolyKit has two windows besides the main one: the desktop Kip and the Kip panel. An addon can bring scripts and styles to each, change Kip's lines and names there, and talk to its main module.",
      "keywords": [
        "kip",
        "desktop kip",
        "pet",
        "panel",
        "window",
        "lines",
        "styles"
      ],
      "related": [
        "addon-manifest",
        "addon-fit"
      ],
      "sections": [
        {
          "id": "manifest",
          "title": "Adding files to a window",
          "blocks": [
            [
              "p",
              "List the files per window in `addon.json`. The windows are `kipPet` (the desktop Kip) and `kipPanel` (the panel and Spotlight that open from him)."
            ],
            [
              "code",
              "addon.json",
              "{\n  \"windows\": {\n    \"kipPet\": { \"scripts\": [\"windows/kip.js\"], \"styles\": [\"windows/kip.css\"] },\n    \"kipPanel\": { \"styles\": [\"windows/panel.css\"] }\n  }\n}"
            ],
            [
              "p",
              "Your theme already reaches these windows, so most addons need nothing here."
            ]
          ]
        },
        {
          "id": "api",
          "title": "The window API",
          "blocks": [
            [
              "code",
              "windows/kip.js",
              "PolyKitAddonWindow.register('myuni', (api) => {\n  api.kip.addLines('mug', ['Clink! Library coffee, the finest on campus.']);\n  api.on('attendance:changed', (data) => { /* … */ });\n});"
            ],
            [
              "table",
              [
                "Member",
                "What it does"
              ],
              [
                [
                  "`api.window`",
                  "`'kipPet'` or `'kipPanel'`."
                ],
                [
                  "`api.kip.addLines(bank, lines)`",
                  "Adds lines to a message bank, such as `mug` or `pomodoroBreak`."
                ],
                [
                  "`api.invoke(name, …args)`, `api.on(name, fn)`",
                  "The same as in the main window: call your main module, and hear its `api.emit`."
                ],
                [
                  "`api.themes`",
                  "The current theme."
                ]
              ]
            ],
            [
              "note",
              "What Kip says on the desktop is worked out in the main window, so change those lines from your app script too. He says it wherever he is, on his Today card or on the desktop."
            ]
          ]
        }
      ]
    }
  ]);
})(typeof window !== 'undefined' ? window : globalThis);

// Docs pages: Power tools. Format: src/shared/helpDocs.js.
(function attachHelpPagesPower(pkRoot) {
  'use strict';
  const Docs = pkRoot.PolyKitHelpDocs || require('../../../../shared/helpDocs.js');
  const Views = pkRoot.PolyKitViews || require('../../../../shared/views.js');
  const McpCatalog = pkRoot.PolyKitMcpCatalog || require('../../../../shared/mcpCatalog.js');
  const TAB_KEY_RANGE = `key:Mod+1–${Views?.WORKSPACE_TAB_ORDER?.length || 6}`;

  Docs.addPages([
  {
    id: 'spotlight',
    group: 'power',
    title: 'Spotlight',
    kicker: 'Jump anywhere',
    guide: 'Start a line with `+task` and Spotlight makes the task, date and all.',
    icon: 'search',
    summary: 'One box for pages, courses, tasks, assignments, tags and the words inside your course files. Start with a plus to make a task, exam, note or focus session in one line.',
    open: { view: 'dashboard', label: 'Try it on Today' },
    hero: { showcase: 'spotlight-plus', caption: 'Type a task in one line and the preview shows the course, due date and priority Spotlight found before you press Enter. Filters like `is:overdue` narrow the search to one kind of thing.' },
    keywords: ['search', 'jump', 'command', 'prefix', 'find', 'files', 'quick add', 'filter'],
    sections: [
      { id: 'open', title: 'Open it and go', blocks: [
        ['p', 'Press {kbd:nav.spotlight} anywhere in PolyKit, or click {ui:Search} at the top. Type a few letters, move with the arrow keys and press Enter. Press the same key again to close it.'],
        ['showme', 'spotlight-search', 'Show me the Search button'],
        ['p', 'A plain search looks through pages, courses, tasks, assignments, quizzes and tags, plus actions like switching the theme or syncing everything.'],
        ['keys', [['nav.spotlight', 'Open or close Spotlight', 'help-key-spotlight-page']]],
      ] },
      { id: 'filters', title: 'Narrow the search', blocks: [
        ['p', 'Start with a filter to search one kind of thing. {ui:Filter} in Spotlight lists them all, so you never need to remember them.'],
        ['table', ['Type', 'Searches'], [
          ['`files:`', 'The text inside your synced slides, PDFs and sheets, with the slide or sheet it is on.'],
          ['`materials:`', 'File and material names in your Moodle courses. It needs you signed in to Moodle.'],
          ['`assign:`', 'Moodle assignments and whether you submitted them.'],
          ['`quiz:`', 'Moodle quizzes and when they close.'],
          ['`course:`', 'Results for one course, like `course:IT6012`.'],
          ['`task:`', 'Your own tasks and exams.'],
          ['`tag:`', 'Notes and decks that share a tag.'],
          ['`is:pending`', 'Assignments you have not submitted.'],
          ['`is:overdue`', 'Tasks and assignments past their due date.'],
        ]],
        ['launch', [['files: ', 'Search inside your course files'], ['assign: ', 'Find an assignment'], ['is:pending ', 'What you have not handed in'], ['is:overdue ', 'What is past due']]],
        ['tip', 'Open a `files:` result to preview the page right in PolyKit, then add it to a note or open it in its own app.'],
      ] },
      { id: 'create', title: 'Make things in one line', blocks: [
        ['p', 'Start with a plus and Spotlight turns the line into something new. A preview shows what it understood before anything is saved.'],
        ['table', ['Start with', 'What you get'], [
          ['`+task`', 'A task. Write the date the way you would say it: `+task IT6012 report Friday 2pm !high`. Words like midterm, final or viva make it an exam by themselves.'],
          ['`+exam`', 'Always an exam, whatever the words.'],
          ['`+note`', 'A line in today\'s journal. Course codes become tags.'],
          ['`+pomo`', 'A focus session. Try `+pomo deep` for 50 minutes, `+pomo sprint` for 15, or `+pomo 45/10 4 cycles`.'],
        ]],
        ['launch', [['+task ', 'Make a task'], ['+exam ', 'Add an exam'], ['+note ', 'Write in today\'s journal'], ['+pomo ', 'Start a focus session']]],
        ['p', 'Press Enter to save it. To check every detail first, press {key:Mod+E} and it opens in the full editor with everything filled in.'],
        ['note', 'Dates like `tomorrow`, `next week`, `in 3 days`, `18/12` (day first) and `end of next month` all work. A weekday on its own means the next one, never today.', 'Dates it understands'],
      ] },
      { id: 'anywhere', title: 'From any app', blocks: [
        ['p', 'Spotlight can also open over other apps, so you can add a task without switching to PolyKit. This is off until you turn on {ui:Work from any app} for it in [[keyboard-shortcuts|Keyboard shortcuts]].'],
      ] },
      { id: 'private', title: 'What stays on your computer', blocks: [
        ['p', 'Spotlight searches the copies PolyKit already keeps on your computer, so what you type is not sent anywhere. The one exception is `materials:`, which asks Moodle for file names using your sign-in.'],
      ] },
    ],
    related: ['keyboard-shortcuts', 'offline-vault', 'tasks'],
  },
  {
    id: 'keyboard-shortcuts',
    group: 'power',
    title: 'Keyboard shortcuts',
    kicker: 'Every key',
    guide: 'Click any key on this page to try it right now.',
    webGuide: 'These are the keys PolyKit starts with. Change any of them in Settings.',
    icon: 'keyboard',
    summary: 'Every shortcut in PolyKit, which ones work from anywhere on your computer, and how to change them.',
    open: { view: 'settings', label: 'Change shortcuts' },
    keywords: ['keys', 'hotkeys', 'rebind', 'global', 'zoom', 'sidebar', 'tabs', 'shortcut'],
    sections: [
      { id: 'first', title: 'Learn these first', blocks: [
        ['p', 'A handful of keys cover most of a day in PolyKit. Every key on this page is the one set on your computer right now, so if you change one in Settings, this page changes with it. Click a key to try it.', { web: 'A handful of keys cover most of a day in PolyKit. These are the keys it starts with. In the app, this page shows the keys set on your computer, and clicking one tries it.' }],
        ['keys', [
          ['nav.spotlight', 'Search everything with Spotlight', 'help-key-spotlight-list'],
          [TAB_KEY_RANGE, 'Jump to a workspace tab'],
          ['nav.prevTab', 'Previous workspace tab'],
          ['nav.nextTab', 'Next workspace tab'],
          ['general.newTask', 'New task'],
          ['study.pomodoro', 'Show or hide the focus timer'],
          ['notebook.quickCapture', 'Add a line to today\'s journal'],
          ['general.sync', 'Sync Moodle and your timetable'],
          ['view.help', 'Open these docs'],
          ['key:Mod+,', 'Open Settings'],
        ]],
        ['note', 'The number keys follow the sidebar from the top: Today, Tasks, Calendar, Moodle Hub, Study Hub, then AI Integration. The tab keys go round the same list and wrap at the ends. Workspaces that addons add have no number key.', 'Which number is which'],
        ['p', 'Press {key:/} when you are not typing to jump to the search box of the page you are on. Pages without one open Spotlight instead.'],
      ] },
      { id: 'anywhere', title: 'From any app', blocks: [
        ['p', 'Four shortcuts can also work while another app is in front, so you can catch a task or start a focus session without switching windows. They are off until you turn them on, one at a time.'],
        ['table', ['Shortcut', 'From another app it'], [
          ['{kbd:nav.spotlight}', 'Opens a floating Spotlight.'],
          ['{kbd:general.newTask}', 'Makes a task.'],
          ['{kbd:study.pomodoro}', 'Starts or pauses the timer.'],
          ['{kbd:notebook.quickCapture}', 'Adds a line to today\'s journal.'],
        ]],
        ['steps', [
          'Open Settings, find **Keyboard Shortcuts** and choose {ui:Manage Shortcuts…}.',
          'Turn on {ui:Work from any app} under the shortcut. It uses the same keys unless you pick {ui:Customize…} to give it different ones.',
          'Those shortcuts now show a **Global** tag.',
        ]],
        ['p', 'Kip\'s three keys always work from any app, because Kip lives on your desktop. They are listed under **Desktop Kip** below.'],
        ['tip', 'Playing a game or using an app that needs the same keys? Choose {ui:Pause Global} in the shortcut list. Every key still works inside PolyKit, and other apps get theirs back until you choose {ui:Resume Global}.', 'Need your keys back for a while?'],
        ['warn', 'If another app or your system already owns a key, PolyKit cannot take it and shows **Taken by another app or the system**. It also tells you when a key is common in other apps, and offers one that is free.'],
      ] },
      { id: 'change', title: 'Change a shortcut', blocks: [
        ['steps', [
          'Open Settings and choose {ui:Manage Shortcuts…} under **Keyboard Shortcuts**.',
          'Select the keys next to an action, then press the new keys. Changes save as soon as you make them.',
          'If those keys already belong to another action, PolyKit names it. Choose {ui:Replace} to move them, or {ui:Cancel}.',
        ]],
        ['showcase', 'shortcut-rebind', 'New task is given keys that Daily Review already uses. PolyKit names the clash, and {ui:Replace} moves the keys over, leaving Daily Review with none.'],
        ['showme', 'settings-shortcuts', 'Show me Keyboard Shortcuts in Settings'],
        ['list', [
          'To take a key off an action, select it and press Backspace or Delete on its own.',
          'To start over, choose {ui:Reset All to Defaults}.',
          'The search box at the top of the list finds an action by name.',
        ]],
        ['note', 'Keys inside one page, like rating cards with 1 to 4, belong to that page and cannot be changed. They are listed with each group below.'],
      ] },
      { id: 'list-navigation', title: 'Getting around', blocks: [['shortcuts', 'navigation']] },
      { id: 'list-study', title: 'Study Hub and Pomodoro', blocks: [['shortcuts', 'study']] },
      { id: 'list-notebooks', title: 'Notebooks', blocks: [['shortcuts', 'notebooks']] },
      { id: 'list-general', title: 'General', blocks: [['shortcuts', 'general']] },
      { id: 'list-kip', title: 'Desktop Kip', blocks: [
        ['shortcuts', 'kip'],
        ['p', 'After {kbd:kip.menu} opens Kip\'s round menu, press 1 to 9 to pick an item. More in [[kip]].'],
      ] },
      { id: 'list-addons', title: 'From addons', blocks: [['shortcuts', 'addons']] },
    ],
    related: ['spotlight', 'navigating', 'kip', 'settings'],
  },
  {
    id: 'ai-mcp',
    group: 'power',
    title: 'AI and MCP',
    kicker: 'Bring your own AI',
    guide: 'Your AI app can read your courses, but it can never submit anything to Moodle.',
    icon: 'bridge',
    summary: 'Connect Claude Desktop, Gemini, VS Code or another AI app to PolyKit so it can read your courses, write notes and decks, and build widgets, with you deciding what it may change.',
    open: { view: 'ide', label: 'Open AI Integration' },
    hero: { showcase: 'mcp-connect', caption: 'An AI app connects to PolyKit, asks what is due, and calls the read-only `polykit_moodle_courses` tool. Its answer comes from your real deadlines.' },
    keywords: ['ai', 'mcp', 'claude', 'gemini', 'vs code', 'antigravity', 'cursor', 'assistant', 'bridge', 'token', 'port', 'prompt'],
    sections: [
      { id: 'what', title: 'What it does', blocks: [
        ['p', 'MCP is the common way AI apps plug into other software. PolyKit runs a small MCP server on your computer, and once your AI app is connected it can use what PolyKit already knows: your courses, deadlines, slides and timetable. Ask it for a briefing, a study guide from this week\'s slides or a deck of exam questions, and it works from your real coursework instead of guessing.'],
        ['cards', [
          ['cap', 'Reads your coursework', 'Moodle courses, assignments, files, quizzes and grades, plus your class timetable. It never submits or changes anything there.'],
          ['notebook', 'Writes notes', 'Makes new notebooks and pages, and edits a page only when you hand it that page\'s ID.'],
          ['cards', 'Builds decks', 'Makes Study Hub decks in any of the {fact:questionTypeCount} question types, and edits a deck you hand it by ID.'],
          ['widget', 'Builds widgets', 'Writes small Today cards that only run once you approve them. See [[ai-widgets]].'],
        ]],
        ['p', 'Everything happens on the **AI Integration & MCP** page. Open it from the sidebar or with {kbd:view.ide}.'],
        ['keys', [['view.ide', 'Open AI Integration & MCP']]],
      ] },
      { id: 'connect', title: 'Connect your AI app', blocks: [
        ['steps', [
          'Open **AI Integration & MCP**. Leave **Local Bridge** switched on and wait for the green **Running · :{fact:mcpPort}** pill.',
          'Under **Connect a Client**, pick your app.',
          'Press {ui:Copy Config} and paste it where the hint below the buttons says. If the file already has other servers, merge PolyKit in next to them.',
          'Restart your AI app, then ask it something like "What is due this week?"',
        ]],
        ['showme', 'mcp-switch', 'Show me the Local Bridge switch'],
        ['table', ['Pick', 'What you copy', 'Where it goes'], [
          ['Claude Desktop', 'Settings that connect through `mcp-remote`, with your token in them.', '{os:`%APPDATA%\\Claude\\claude_desktop_config.json`|`~/Library/Application Support/Claude/claude_desktop_config.json`}'],
          ['Gemini', '{os:Nothing yet. Gemini does not support local MCP servers on Windows, so the button is off.|A launch command. The button reads **Copy Launch Command**.}', '{os:Not available on Windows.|Gemini\'s "Connect to an MCP server" dialog.}'],
          ['Antigravity / VS Code', 'Settings that start PolyKit\'s server with `node`.', '`~/.gemini/config/mcp_config.json` for Antigravity. For VS Code press {ui:Copy for VS Code} and paste into VS Code\'s `mcp.json`.'],
          ['Any', 'A setup prompt.', 'Paste it into your assistant and it connects itself.'],
        ]],
        ['note', 'Claude Desktop, Gemini and Antigravity / VS Code all need Node.js installed on your computer. Claude Desktop, Gemini and the setup prompt talk to PolyKit while it runs, so keep PolyKit open, or turn on **Keep Running in Background** in [[settings|Settings]] so closing the window does not stop it. Antigravity and VS Code start their own copy of PolyKit\'s server, so they work even when PolyKit is closed.', 'Good to know'],
        ['tip', 'Using Cursor, Windsurf, LM Studio or Claude Code? Open **Show Raw Config & Token** and copy the **Direct stdio** settings or the **Direct stdio command**, or pick **Any** and paste the setup prompt.', 'Other apps'],
        ['open', 'ide', 'Open AI Integration & MCP'],
      ] },
      { id: 'check', title: 'Check the connection', blocks: [
        ['p', 'Press {ui:Test MCP Server}. PolyKit connects to its own server the way an AI app would, and the pill should read **Ready · {fact:mcpToolCount} tools**.'],
        ['table', ['You see', 'What it means'], [
          ['**Running · :{fact:mcpPort}**', 'The server is up on that port.'],
          ['**Disabled**', '**Local Bridge** is off. Turn it on to connect.'],
          ['**Port Error**', 'Something stopped the server. If another program has the port, choose {ui:Use Free Port}: PolyKit moves to a free one, and you copy the config again.'],
          ['**Last client request**', 'When an AI app last talked to PolyKit. It turns green when that was in the last 15 minutes.'],
        ]],
      ] },
      { id: 'prompts', title: 'Ready-made prompts', blocks: [
        ['p', 'The **Quick Prompt Launcher** has prompts that already name the right tools. Press {ui:Copy} and paste it into your AI app.'],
        ['table', ['Prompt', 'What you get'], [
          ['**Daily Briefing**', 'Today\'s classes, what is due in the next 7 days, and new announcements, most urgent first.'],
          ['**Exam Study Guide from Slides**', 'A topic by topic guide from a course\'s slides, with the file each point came from. Put your course code in first.'],
          ['**Edit a Notebook Page**', 'Pick a page and the prompt carries its ID, so the AI can read and edit that one page.'],
          ['**Populate a Study Deck**', 'Pick a deck and the prompt carries its ID, so the AI can fill it with cards.'],
        ]],
        ['tip', 'You can also copy a page or deck prompt where you work: use the arrow next to {ui:Copy ID} in the Notebooks or Decks ribbon. More in [[mcp-tools]].'],
      ] },
      { id: 'activity', title: 'See what it changed', blocks: [
        ['p', '**Live AI Activity** lists every note, deck or widget an AI app changed and every file it downloaded, newest first. Press {ui:Open →} on an entry to jump straight to that note, deck or widget.'],
        ['p', 'Only changes are listed, not what it read.'],
      ] },
      { id: 'control', title: 'Stay in control', blocks: [
        ['list', [
          'The server only answers your own computer (`127.0.0.1`), and every request has to carry your bearer token.',
          'The copied settings and the setup prompt contain that token. Treat it like a password and paste it only into apps you trust.',
          'If it leaks, press {ui:Regenerate Token} under **Show Raw Config & Token**. Connected apps disconnect until you copy the new config.',
          'Switch **Local Bridge** off to stop the server completely.',
        ]],
        ['warn', 'Whatever your AI app reads through PolyKit, such as grades, your timetable or slides, goes to that app and the company that runs it. PolyKit cannot control what happens to it there, so check your AI app\'s own privacy settings.', 'Where your data goes'],
        ['note', 'The token is saved as plain text in PolyKit\'s `config.json` in your data folder, next to your Moodle token. {ui:Clear All Credentials} in Settings does not change it: use {ui:Regenerate Token} for that.'],
        ['p', '**Turbo Mode** under **Advanced: Turbo Mode** lets most changes happen without your AI app asking first. It is off by default and not recommended. [[mcp-tools|MCP tools]] explains exactly what it changes.'],
      ] },
    ],
    related: ['mcp-tools', 'ai-widgets', 'privacy', 'settings'],
  },
  {
    id: 'mcp-tools',
    group: 'power',
    title: 'MCP tools',
    kicker: 'What your AI can do',
    icon: 'tools',
    summary: 'The {fact:mcpToolCount} tools your AI app gets through PolyKit, plus any that addons add, what each one can read or change, how Copy ID keeps your notes private, and what Turbo Mode really does.',
    open: { view: 'ide', label: 'Open AI Integration' },
    keywords: ['tools', 'turbo', 'read only', 'permissions', 'copy id', 'page id', 'deck id', 'moodle', 'timetable', 'addon', 'schema'],
    sections: [
      { id: 'all', title: 'All {fact:mcpToolCount} tools', blocks: [
        ['p', 'Your AI app sees these tools once it is connected. On the **AI Integration & MCP** page, {ui:Inspect Tools ▾} shows them in three groups.'],
        ['table', ['Tool', 'What it does', 'Changes'], (McpCatalog?.MCP_TOOLS || []).map((t) => [`\`${t.name}\``, t.helpDesc, t.changes])],
        ['note', 'No tool can submit, post or change anything on Moodle, run code or commands, or open a file path or web address of its choosing.', 'What none of them can do'],
        ['p', 'Installed addons can add tools of their own. They show up in {ui:Inspect Tools ▾} next to these, and each addon\'s own help page says what its tools do.'],
      ] },
      { id: 'reading', title: 'Reading your courses', blocks: [
        ['p', 'The Moodle tools use your PolyKit sign-in. If you are not signed in to Moodle in PolyKit, they say so and stop.'],
        ['list', [
          'Files are named by a `material_id` that PolyKit gives out, so the AI can only reach your course files, never any address or path.',
          'Search matches file names, titles and descriptions across up to 12 of your active courses. It does not search inside files.',
          '**Read** turns slides, PDFs, Word and Excel files, web pages, text and code files into text: up to 20 files or a whole course in one go, 40,000 characters at a time by default and up to 120,000. Files over 15 MB are skipped.',
          'Downloads land in a `downloads` folder inside PolyKit\'s data folder, unless the AI names another folder.',
          'Big downloads keep going in the background, and the AI gets a job to check on. They go through PolyKit\'s polite download queue, so Moodle is not flooded.',
        ]],
        ['p', '`polykit_timetable` answers from the timetable PolyKit has saved, whether you typed it in or an addon synced it. It does not go online.'],
      ] },
      { id: 'ids', title: 'Your notes and decks stay private', blocks: [
        ['p', 'An AI can make as many new notebooks, pages and decks as it likes. To touch one that already exists, it needs that item\'s ID, and only you can give it. There is no tool that lists or searches your notes or decks, and a wrong ID gets the same "not found" as a deleted one.'],
        ['steps', [
          'Open the page or deck in Study Hub.',
          'Press {ui:Copy ID} in the ribbon, or right-click it in the sidebar and choose {ui:Copy ID}. For a whole prompt with the ID in it, choose {ui:Copy AI Prompt}.',
          'Paste it into your AI app with what you want done.',
        ]],
        ['p', 'To save a change, the AI must send the page\'s revision. If you changed the page in the meantime, nothing is written and the AI is told to read it again. Pages cannot be moved, trashed or deleted through MCP.'],
        ['warn', 'Decks are different: with a deck\'s ID, an AI can remove cards or delete the whole deck. Hand out a deck ID only for a deck you are happy to have changed.'],
      ] },
      { id: 'turbo', title: 'Asking first, and Turbo Mode', blocks: [
        ['p', 'Each tool tells your AI app whether it only reads or can change things. Careful apps, such as Claude Desktop, ask you first when a tool can change things. Whether and how it asks is up to your AI app, not PolyKit.'],
        ['table', ['Tools', 'Normally', 'With Turbo Mode on'], [
          ['Courses, assessments, timetable, notes read, schema guide', 'Read only', 'Read only'],
          ['Assignments, materials, notes write, widgets', 'Marked as changing things', 'Marked as read only, so most apps stop asking'],
          ['Study decks', 'Marked as able to delete', 'Still marked as able to delete'],
        ]],
        ['warn', 'Turbo Mode only changes these labels, never what a tool can do. With it on, downloads, note changes and widget changes usually happen without a question, even when the AI misunderstood you. Reconnect your AI app after switching it, so the app picks up the new labels.', 'Turbo Mode'],
        ['open', 'ide', 'Open AI Integration & MCP'],
      ] },
      { id: 'tips', title: 'Get better answers', blocks: [
        ['list', [
          'Ask the AI to read `polykit_schema_guide` first when it writes notes, cards or widgets. It explains the exact format and saves failed attempts.',
          'For a study guide, give the course code and, if you like, the week. One read of a whole course beats many small ones.',
          'If a call fails, the error names the missing or wrong field, and good AI apps fix it on their own.',
        ]],
      ] },
    ],
    related: ['ai-mcp', 'ai-widgets', 'decks', 'notebooks'],
  },
  {
    id: 'ai-widgets',
    group: 'power',
    title: 'AI-built widgets',
    kicker: 'Widgets on demand',
    icon: 'magic',
    summary: 'Ask your AI app for a custom Today card, like a countdown, a study chart or a live score. It runs in a locked sandbox, and only after you approve exactly what it may read and reach.',
    open: { view: 'dashboard', label: 'Open Today' },
    keywords: ['widget', 'ai', 'custom', 'sandbox', 'approve', 'made by ai', 'today', 'card'],
    sections: [
      { id: 'what', title: 'A widget made for you', blocks: [
        ['p', 'Any idea for a Today card can become one. Your AI app writes it as a small web page and saves it through PolyKit. It waits on the shelf until you add it, then shows you exactly what it wants before it runs.'],
        ['cards', [
          ['chart', 'Reads', 'Only the PolyKit data you approve, such as deadlines, study progress or Kip\'s level.'],
          ['link', 'Connects to', 'Only the websites you approve, up to 8, over https.'],
          ['open', 'Can', 'Only the actions you approve, like opening a page in PolyKit or starting a timer.'],
          ['shield', 'Sandboxed', 'It cannot touch PolyKit, your files, cookies or other widgets.'],
        ]],
      ] },
      { id: 'make', title: 'Make one', blocks: [
        ['steps', [
          'Connect your AI app first (see [[ai-mcp]]). Then ask for what you want, for example "Make me a Today widget that counts down to my next exam."',
          'When it is saved, PolyKit tells you it is ready, and a **Review & Add** button appears at the top of Today.',
          'Press it (or {ui:Customize}), find the widget under **Made by AI**, and press {ui:Add} or drag it onto the board. Press {ui:Done}.',
          'On the widget\'s card, check what it asks for and press {ui:Approve}. It starts straight away.',
        ]],
        ['tip', 'Ask the AI to read the widgets guide in `polykit_schema_guide` first. It learns the colours and ready-made styles that follow your light or dark theme.', 'Better looking widgets'],
        ['open', 'dashboard', 'Go to Today'],
      ] },
      { id: 'approve', title: 'What you approve', blocks: [
        ['p', 'The approval card lists the data under **Reads**, the websites under **Connects to** and the actions under **Can**. Open {ui:View code} to see the whole widget. {ui:Remove} deletes it instead.'],
        ['table', ['It may ask to read', 'It may ask to'], [
          ['Deadlines, Assignments, Timetable', 'Open PolyKit pages'],
          ['Tasks, Grades, Addon scopes', 'Open study decks, tasks or courses'],
          ['Study deck stats, Study progress', 'Start a timer (asks first)'],
          ['Pomodoro timer, Kip\'s level, Course list', 'Open web links (asks first)'],
        ]],
        ['p', 'Grades are highlighted as sensitive. Actions only run when you click inside the widget. Starting a timer asks you once for each widget, and opening a link asks every time.'],
        ['warn', 'A widget that reads your deadlines, assignments, timetable, tasks, grades or an addon personal scope and also connects to a website could send that data there. PolyKit shows a separate box for this, and {ui:Approve} stays off until you tick it. If the widget\'s code changes later, you are asked again.', 'Personal data and websites'],
      ] },
      { id: 'limits', title: 'What it can and cannot do', blocks: [
        ['list', [
          'It runs in its own locked box, with no access to the rest of PolyKit or your files.',
          'It can only reach the websites you approved, and never with your passwords.',
          'If it misbehaves or freezes, PolyKit stops it and shows {ui:Reload widget}.',
        ]],
      ] },
      { id: 'change', title: 'Change or delete it', blocks: [
        ['p', 'Ask your AI app to change the widget and it updates in place. If the new version asks for more data, websites or actions, it stops and the approval card comes back.'],
        ['note', 'A change that keeps the same permissions runs straight away without asking again, unless the widget shares personal data with a website. With [[mcp-tools|Turbo Mode]] on, your AI app may make such a change without asking you either, so check **Live AI Activity** on the AI page now and then.'],
        ['list', [
          'To take it off the board but keep it, remove it in {ui:Customize}. It goes back under **Made by AI**.',
          'To delete it for good, press {ui:Delete} on its card under **Made by AI**, or {ui:Remove} on its approval card. This cannot be undone.',
          'Your AI app cannot delete widgets, only you can.',
        ]],
      ] },
    ],
    related: ['ai-mcp', 'mcp-tools', 'today-widgets', 'today-board'],
  },
  {
    id: 'settings',
    group: 'power',
    title: 'Settings and system',
    kicker: 'Make it yours',
    icon: 'gear',
    summary: 'Accounts, calendar feeds, theme and zoom, start-up and background, notifications, study tuning, and where PolyKit keeps your files.',
    open: { view: 'settings', label: 'Open Settings' },
    keywords: ['settings', 'theme', 'dark mode', 'zoom', 'notifications', 'storage', 'background', 'startup', 'tray', 'menu bar', 'moodle', 'timetable', 'addons', 'password', 'data folder'],
    sections: [
      { id: 'around', title: 'Find your way around', blocks: [
        ['p', 'Open Settings with {kbd:view.settings} or the Settings button at the bottom of the sidebar. Pick a section from the list on the left (a dropdown when the window is narrow), or search them all. Changes save as you make them.'],
        ['table', ['Part', 'What is there'], [
          ['**Accounts**', 'Your Moodle sign-in, and the sign-ins addons add.'],
          ['**General**', 'Updates, start-up, background, the menu bar item, Break Arcade, PDF credit and keyboard shortcuts.'],
          ['**Appearance**', 'Theme and interface zoom.'],
          ['**Notifications**', 'Which desktop alerts you get, and when.'],
          ['**Study**', 'How flashcard reviews are scheduled, and the code runner.'],
          ['**Calendar**', 'Your class timetable, weekend and first day of the week, then calendar feeds and where exported tasks open. More in [[calendar]].'],
          ['**Addons**', 'Install, switch off, remove and set up addons. More in [[addons]].'],
          ['**Storage & Data**', 'Offline course files, saved sign-ins, export, import and resetting settings.'],
          ['**About**', 'The version, your data folder and restarting PolyKit.'],
        ]],
        ['keys', [['view.settings', 'Open Settings'], ['general.theme', 'Switch light and dark'], ['nav.zoomIn', 'Zoom in'], ['nav.zoomOut', 'Zoom out'], ['nav.zoomReset', 'Reset zoom']]],
      ] },
      { id: 'accounts', title: 'Accounts', blocks: [
        ['steps', [
          'Under **Moodle Account**, enter your university\'s **Moodle URL**, then your username and password, or paste a Moodle Mobile security token, and press {ui:Connect & Save Moodle}.',
        ]],
        ['table', ['Sign-in', 'What PolyKit keeps'], [
          ['Moodle', 'Your Moodle URL and username, and not your password: it is used once to get a Moodle token, and the token is saved as plain text in `config.json`.'],
          ['Addons', 'Whatever each addon saves. An addon that keeps a password has it encrypted by {os:Windows|the macOS Keychain} when your system allows it.'],
        ]],
        ['p', '{ui:Sign Out} on the Moodle card signs you out of Moodle. {ui:Clear All Credentials} under **Storage & Data** signs you out of everything, addons included, and keeps your notes, tasks and decks.'],
      ] },
      { id: 'look', title: 'Look and start-up', blocks: [
        ['p', 'Pick {ui:Light · Paper}, {ui:Dark · Obsidian} or {ui:System · Auto}, which follows your computer and is the default. **Interface Zoom** makes all of PolyKit bigger or smaller.'],
        ['showme', 'settings-theme', 'Show me the theme choices'],
        ['table', ['Setting', 'What it does'], [
          ['**Start PolyKit Automatically**', 'Opens PolyKit when you log in. On by default.'],
          ['**Keep Running in Background**', '{os:Closing the window keeps PolyKit in the system tray.|Closing the window keeps PolyKit running. With the menu bar item on, even quitting keeps it running, and only Quit in its menu bar menu stops it.} Timers, notifications and the AI server keep working. On by default.'],
          ['**Menu Bar Item**', '{os:Only on macOS.|Shows PolyKit and your next class or deadline in the menu bar.}'],
          ['**Launch Break Arcade in Full Screen**', 'Opens Kip\'s break games full screen, or in a window when off.'],
          ['**Open PolyKit To**', 'The page you see at start-up: Today, another page, or the one you left open.'],
          ['**Start Hidden at Login**', 'Starts without opening the window. Shown when automatic start and background running are both on.'],
        ]],
        ['tip', 'Turning off **Keep Running in Background** means closing the window quits PolyKit, so reminders and connected AI apps stop too.'],
      ] },
      { id: 'notifications', title: 'Notifications', blocks: [
        ['p', 'Switch alerts on and press {ui:Send Test Alert} to check they reach you. Then choose what you hear about:'],
        ['p', 'Tasks and exams and upcoming classes are on from the start, and addons can add switches of their own here. Turn on **Moodle Assignment Deadlines** and **Moodle Quizzes Closing Soon** too if you want a nudge before Moodle work is due. You can also choose how early each alert comes.'],
        ['note', 'The times and intervals are under **Timing**.'],
      ] },
      { id: 'study', title: 'Study', blocks: [
        ['p', 'These tune how Study Hub schedules reviews. The defaults suit most courses, so change them only with a reason.'],
        ['p', 'Set how much you want to remember, how many new cards and reviews you get a day, and which decks and mode Study Hub opens with. Session defaults and FSRS weights are tucked under their own headings. {ui:Restore Defaults} starts over. Your decks and review history are never touched. More in [[daily-review]].'],
        ['tip', 'Lower **Longest Wait Between Reviews** before finals so nothing is pushed past your exam.'],
      ] },
      { id: 'backup', title: 'Move or back up your data', blocks: [
        ['p', '{ui:Export…} under **Storage & Data** writes your settings, tasks, decks, review history, notebooks, Today, Kip and addons to one file. Offline course files and caches are left out, because PolyKit can download them again.'],
        ['p', 'A plain export holds no passwords, tokens, calendar feed links or addon data. To include them, switch that on and set a password: the whole file is then encrypted, and it cannot be opened without the password.'],
        ['p', '{ui:Import…} shows what a backup holds and asks before it replaces anything. PolyKit restarts, and what was there before is moved to a `backup-before-import` folder inside your data folder. Only import a backup you trust: addons in it run with full access to your data.'],
      ] },
      { id: 'reset', title: 'Reset settings', blocks: [
        ['p', '{ui:Restore Defaults} at the bottom of a section puts that section back. {ui:Reset All Settings} under **Storage & Data** puts every option and shortcut back. Neither touches your sign-ins, tasks, decks, notebooks, addons, feeds or offline files.'],
      ] },
      { id: 'storage', title: 'Storage and your data', blocks: [
        ['p', 'Courses you set to **Keep Offline** in Moodle are saved by subject and week, and their slides and PDFs become searchable with `files:` in [[spotlight]].'],
        ['list', [
          '{ui:Choose Folder…} moves your offline files to a folder you pick. {ui:Reset Default} moves them back.',
          '**{os:Open in File Explorer|Open in Finder}** shows the folder.',
          '{ui:Sync All Now} checks every offline course for new files. Each course also has {ui:Open}, {ui:Sync} and {ui:Delete Files}.',
        ]],
        ['p', '**Local Data & Saved Sign-ins** shows your data folder, where PolyKit keeps your settings, notes, decks, tasks and caches: {os:`%APPDATA%\\PolyKit`|`~/Library/Application Support/PolyKit`}.'],
        ['open', 'settings', 'Open Settings'],
      ] },
    ],
    related: ['setup', 'privacy', 'keyboard-shortcuts', 'offline-vault'],
  },
]);
})(typeof window !== 'undefined' ? window : globalThis);

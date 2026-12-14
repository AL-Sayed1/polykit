// Docs pages: Get started. Format: src/shared/helpDocs.js.
(function attachHelpPagesStart(pkRoot) {
  'use strict';
  const Docs = pkRoot.PolyKitHelpDocs || require('../../../../shared/helpDocs.js');

  Docs.addPages([
    {
      id: 'welcome',
      group: 'start',
      title: 'Welcome to PolyKit',
      kicker: 'PolyKit Docs',
      guide: 'Hi, I\'m Kip! Not sure where to start? Type what you\'re after into the search box.',
      icon: 'spark',
      summary: 'Your classes, Moodle, notes, flashcards and focus sessions in one app made by students, for students. Here is everything it can do, and how to get the most out of each part.',
      keywords: ['start', 'overview', 'features', 'tour', 'home'],
      sections: [
        {
          id: 'everything',
          title: 'Everything in PolyKit',
          blocks: [
            ['p', 'Every feature has its own page. Pick one below, or search for anything with the box at the top left.'],
            ['map'],
          ],
        },
        {
          id: 'first-keys',
          title: 'Keys worth learning first',
          blocks: [
            ['p', 'Click a key to try it right now.'],
            ['keys', [
              ['nav.spotlight', 'Jump anywhere, search files and run actions', 'help-key-spotlight'],
              ['general.newTask', 'Add a task', 'help-key-new-task'],
              ['study.pomodoro', 'Start a focus session', 'help-key-pomodoro'],
              ['notebook.quickCapture', 'Jot something into today\'s journal', 'help-key-capture'],
              ['general.sync', 'Refresh Moodle and your timetable', 'help-key-sync'],
              ['general.theme', 'Switch between light and dark', 'help-key-theme'],
              ['key:Mod+,', 'Open Settings', 'help-key-settings'],
            ]],
            ['p', 'Every shortcut, and how to change them, is in [[keyboard-shortcuts]].'],
          ],
        },
      ],
      related: ['setup', 'navigating', 'kip'],
    },
    {
      id: 'setup',
      group: 'start',
      title: 'Set up your accounts',
      kicker: 'Moodle and your timetable',
      guide: 'Connect Moodle first. Your deadlines and course files fill in by themselves after that.',
      icon: 'key',
      summary: 'Connect your university\'s Moodle for courses and deadlines, and add your weekly class timetable. It takes a minute, and your sign-in stays on your computer.',
      open: { view: 'settings', label: 'Open Settings' },
      keywords: ['login', 'sign in', 'moodle', 'url', 'site', 'address', 'token', 'accounts', 'connect', 'username', 'password', 'sign out', 'timetable', 'schedule', 'classes', 'weekend'],
      sections: [
        {
          id: 'what',
          title: 'What you can connect',
          blocks: [
            ['p', 'PolyKit works with any university or school that runs Moodle. Connect it and add your timetable, and most of the app fills itself in: your classes on Today, deadlines in Tasks and the Calendar, and your course files ready to search.'],
            ['cards', [
              ['book', 'Moodle', 'Your courses and their files, assignments, quizzes, grades and announcements, plus the Moodle Hub and offline course files.'],
              ['calendar', 'Class Timetable', 'The classes you take each week, with times and rooms. You type it in once in Settings, or an addon for your campus fills it in for you.'],
              ['puzzle', 'Addons', 'Extra features for your campus, such as a portal sign-in, more pages or Today cards. See [[addons|Addons]].'],
            ]],
            ['note', 'You can skip any of them. Tasks, the Calendar, PolyNotebooks, Study Hub decks and the Pomodoro timer all work without an account.'],
          ],
        },
        {
          id: 'moodle',
          title: 'Connect Moodle',
          blocks: [
            ['steps', [
              'Open Settings with {key:Mod+,}. **Accounts** is the first section.',
              'In **Moodle Account**, type your **Moodle URL**: the address you open Moodle at in your browser, such as `https://moodle.youruniversity.edu`. PolyKit adds `https://` and removes extra bits like `/login/index.php` for you.',
              'Type your **Username** and **Password**, the ones you use on Moodle.',
              'Choose {ui:Connect & Save Moodle}. When it works, the card shows **Signed in as** and your name.',
            ]],
            ['p', 'Already have a Moodle Mobile token? Paste it into {ui:Or Security Token} instead of a password.'],
            ['tip', 'You can also connect from anywhere: click the {ui:Moodle Offline} chip at the bottom of the sidebar and the {ui:Connect Moodle} window opens. It asks for the same Moodle URL.', 'A shortcut'],
            ['note', 'Some universities sign in to Moodle through their own single sign-on page instead of a Moodle password. If yours does, the plain sign-in may not work, and a sign-in addon for your campus can add the right way in. The window then shows a **Sign in with** list.'],
            ['facts', [
              ['Moodle password', 'Used once, never saved'],
              ['Moodle token', 'Saved on this computer'],
              ['Moodle access', 'Your own account only'],
            ]],
          ],
        },
        {
          id: 'timetable',
          title: 'Add your class timetable',
          blocks: [
            ['steps', [
              'In Settings, find **Class Timetable** under Accounts.',
              'Press {ui:+ Add Class} for each course. Give it a code and a title, then add its meetings: the days, start and end time, and the room.',
              'Pick your **Weekend**, so the week grid shows the days you have classes on.',
              'Press {ui:Save Timetable}.',
            ]],
            ['p', 'Your timetable shows on Today, in the Calendar and in Kip\'s reminders, and your class alerts use it too. Change it any time and save again.'],
            ['tip', 'An addon for your campus can fill the timetable in for you from your student portal. The card then says where it came from.'],
          ],
        },
        {
          id: 'check',
          title: 'Check that it worked',
          blocks: [
            ['p', 'The chips at the bottom of the sidebar show your connections at a glance: **Moodle Live** or **Moodle Offline**, plus a chip for each addon that signs in somewhere.'],
            ['p', 'PolyKit refreshes Moodle by itself about once an hour while you are signed in. To refresh now, choose {ui:Sync All Portals} at the top right or press {kbd:general.sync}. It updates Moodle, your timetable, Tasks, your calendar feeds and any addon that syncs, in one go.'],
            ['keys', [['general.sync', 'Refresh Moodle, your timetable and your feeds']]],
            ['note', 'A manual sync can run once a minute. Press it again too soon and PolyKit tells you how many seconds are left.'],
          ],
        },
        {
          id: 'sign-out',
          title: 'Sign out or switch accounts',
          blocks: [
            ['table', ['Button', 'Where', 'What it removes'], [
              ['{ui:Clear Moodle}', 'Moodle card in Accounts', 'Your Moodle token and the Moodle data PolyKit kept.'],
              ['{ui:Clear}', 'Class Timetable card in Accounts', 'The timetable you typed in or an addon saved.'],
              ['{ui:Clear All Credentials}', 'Storage & Data', 'Every sign-in, addon sign-ins included, and the token your AI assistant uses to reach PolyKit.'],
            ]],
            ['p', 'Each one asks before it does anything. Your notes, tasks and Study Hub decks are always kept. To use a different account, clear the old one and sign in again.'],
            ['p', 'Exactly how each sign-in is stored is on [[privacy|Privacy and safety]].'],
          ],
        },
      ],
      related: ['privacy', 'moodle-courses', 'addons', 'navigating'],
    },
    {
      id: 'navigating',
      group: 'start',
      title: 'Getting around',
      kicker: 'Sidebar, tabs and zoom',
      icon: 'compass',
      summary: 'Move between PolyKit\'s workspaces with the sidebar and keyboard, collapse the sidebar for more room, and zoom the whole app.',
      keywords: ['sidebar', 'tabs', 'zoom', 'views', 'navigation', 'workspace', 'collapse', 'resize', 'tray', 'menu bar', 'sync'],
      sections: [
        {
          id: 'sidebar',
          title: 'The sidebar',
          blocks: [
            ['p', 'Everything in PolyKit lives in six workspaces, listed down the sidebar under **Workspace**. Click one to open it, or press its number.'],
            ['table', ['Workspace', 'What is there', 'Key'], [
              ['Today', 'Your day at a glance: classes, deadlines, Kip and your focus timer.', '{kbd:view.dashboard}'],
              ['Tasks', 'Your own tasks and exams.', '{kbd:view.tasks}'],
              ['Calendar', 'Tasks, your timetable, Moodle deadlines and the calendar feeds you add.', '{kbd:view.calendar}'],
              ['Moodle', 'Courses, files, assignments, quizzes and grades.', '{kbd:view.moodle}'],
              ['Study Hub', 'PolyNotebooks, flashcard decks and your daily review.', '{kbd:view.study}'],
              ['AI Integration & MCP', 'Connect an AI assistant to your coursework.', '{kbd:view.ide}'],
            ]],
            ['p', 'Small counters keep you posted: **Tasks** shows how many tasks are still open, and **Moodle** how much is due this week.'],
            ['p', 'Addons can add their own workspaces under **Addons** in the sidebar. They open by clicking or from Spotlight, and have no number key.'],
            ['p', 'Settings and these docs sit at the very bottom of the sidebar, next to your account card.'],
          ],
        },
        {
          id: 'keyboard',
          title: 'Move with the keyboard',
          blocks: [
            ['keys', [
              ['key:Mod+1–8', 'Jump to a workspace'],
              ['nav.prevTab', 'Previous workspace'],
              ['nav.nextTab', 'Next workspace'],
              ['nav.spotlight', 'Search for anything with Spotlight'],
              ['nav.sidebar', 'Collapse or expand the sidebar'],
            ]],
            ['p', 'The previous and next keys go round the eight workspaces in sidebar order and wrap at the ends.'],
            ['tip', 'Press {key:/} when you are not typing to jump into the search box of the page you are on. Pages without one open Spotlight instead.', 'Search the page you are on'],
            ['p', 'The full list, and how to change any key, is in [[keyboard-shortcuts]].'],
          ],
        },
        {
          id: 'top-bar',
          title: 'The top bar',
          blocks: [
            ['p', 'The bar above every page names where you are and keeps three tools in reach.'],
            ['cards', [
              ['search', 'Search', 'Opens [[spotlight|Spotlight]]: pages, courses, tasks and the words inside your course files, plus one-line commands like `+task`.'],
              ['timer', 'Pomodoro', 'Starts and shows your focus timer. More in [[pomodoro]].'],
              ['repeat', 'Sync', 'Refreshes Moodle, your timetable, Tasks, your calendar feeds and any addon that syncs. Point at it to see when you last synced.'],
            ]],
            ['launch', [['+task ', 'Make a task'], ['+pomo ', 'Start a focus session']]],
            ['note', 'In a very narrow window, Search, Sync and the timer step aside to make room. Their shortcuts still work.'],
          ],
        },
        {
          id: 'room',
          title: 'Make more room',
          blocks: [
            ['steps', [
              'Collapse the sidebar with the button at its top or {kbd:nav.sidebar}. It shrinks to icons, and your connection status becomes two small dots.',
              'Or drag the sidebar\'s right edge to any width from 190 to 340 pixels. Drag it far enough left and it collapses.',
              'Double-click the edge to open a collapsed sidebar, or to put an open one back to its normal width.',
            ]],
            ['p', 'PolyKit remembers the sidebar\'s width and whether it was collapsed.'],
            ['p', 'To make everything bigger or smaller, zoom the whole app. It goes from 70% to 150% in steps of 10%, and the same control sits in Settings under **Appearance** as **Interface Zoom**.'],
            ['keys', [
              ['nav.zoomIn', 'Zoom in'],
              ['nav.zoomOut', 'Zoom out'],
              ['nav.zoomReset', 'Back to 100%'],
            ]],
          ],
        },
        {
          id: 'outside',
          title: 'Beyond the window',
          blocks: [
            ['p', 'Under **Web Links**, the sidebar opens {ui:Moodle Web} and {ui:Outlook Web} in your normal browser, plus any links an addon adds. {ui:Moodle Web} shows once you have saved your Moodle URL. PolyKit does not sign in there for you.'],
            ['p', 'The account card at the bottom shows your Moodle chip, and a chip for each addon that signs in somewhere. Click **Moodle** to sign in, or to manage it once you are connected.'],
            ['p', 'With {ui:Keep Running in Background} on, which it is to start with, closing the window keeps PolyKit running. {os:Find it again in the system tray, whose menu also has **Pomodoro Timer**, **Refresh Portals** and **Quit PolyKit**.|Turn on **Menu Bar Item** in Settings to see your next class or deadline in the menu bar, and use **Quit** in that menu to close PolyKit fully.}'],
            ['open', 'settings', 'Open Settings'],
          ],
        },
      ],
      related: ['spotlight', 'keyboard-shortcuts', 'setup', 'settings'],
    },
    {
      id: 'whats-new',
      group: 'start',
      title: 'What\'s new',
      kicker: 'Recent releases',
      icon: 'gift',
      summary: 'The biggest changes in the latest versions of PolyKit, with links to the pages that explain them.',
      keywords: ['release', 'changelog', 'version', 'update', 'new', '3.0.0', 'addons', '2.2.0', '2.1.2', '2.1.1', '2.1.0', 'notebooks', 'download'],
      sections: [
        {
          id: 'v3-0-0',
          title: 'Version 3.0.0',
          blocks: [
            ['p', '**PolyKit works with any Moodle site, and addons bring your campus features.**'],
            ['cards', [
              ['compass', 'Any Moodle site', 'Enter your school\'s Moodle address when you sign in. See [[setup]].'],
              ['calendar', 'Your class timetable', 'Set up your classes once in **Settings**, and they show on Today, the calendar and Kip.'],
              ['puzzle', 'Addons', 'Install a `.pkaddon` file in **Settings** and restart to add campus features, pages and sign-in methods. See [[addons]].'],
              ['tools', 'Build your own', 'The developer guide at the end of Help covers the whole addon API. See [[addon-guide]].'],
            ]],
            ['list', [
              'Campus-specific features, such as a student portal timetable, now come from addons instead of being built in.',
              'Start PolyKit with `POLYKIT_ADDONS=off` to skip every addon once.',
            ]],
          ],
        },
        {
          id: 'v2-2-0',
          title: 'Version 2.2.0',
          blocks: [
            ['p', '**Help becomes PolyKit Docs, and PolyKit fits small windows better.**'],
            ['cards', [
              ['book', 'PolyKit Docs', 'One page for each feature, with search, an **On this page** outline, live demos drawn from the app and {ui:Show me} buttons.'],
              ['search', 'A floating Spotlight', 'From another app, Spotlight floats near the top of your screen. New actions switch the theme, sync all portals and pop Kip out.'],
              ['keyboard', 'Work from any app', 'Spotlight, Pomodoro, quick note and new task have a {ui:Work from any app} switch on their own row. See [[keyboard-shortcuts]].'],
              ['stack', 'Deck Trash', 'Deleted decks wait in a **Trash** under the deck list for 30 days, with {ui:Restore}.'],
            ]],
            ['list', [
              '{ui:Pause Global Shortcuts} in {os:the tray menu|the menu bar menu} gives every key back to other apps until you resume.',
              'Kip\'s card on Today has a light look to match the light theme, and {ui:Edit layout} is now {ui:Customize}.',
              'Deleting a task offers {ui:Undo}. Deleting an exam task or a question asks first.',
              'In a narrow window, Search in the top bar shrinks to an icon, and the Settings jump bar shows which section you are in.',
            ]],
            ['p', 'More in [[spotlight]], [[decks]] and [[today-board]].'],
          ],
        },
        {
          id: 'v2-1-2',
          title: 'Version 2.1.2',
          blocks: [
            ['p', '**A calmer Spotlight, and shorter messages from Kip.**'],
            ['list', [
              '[[spotlight|Spotlight]]\'s search bar stays in one place, and results no longer collapse while you type.',
              'With nothing to show, Spotlight gives a single **No results** row. Signed in to Moodle, press Enter on it to search every file and material name.',
              'Spotlight fades in and out and resizes smoothly. Reduce motion turns the animation off.',
              'Kip\'s message cards now leave after 10 seconds at most.',
              'On a Mac with {ui:Keep Running in Background} and the menu bar item on, quitting from the Dock leaves PolyKit in the menu bar. Only **Quit** in the menu bar menu stops it.',
            ]],
          ],
        },
        {
          id: 'v2-1-1',
          title: 'Version 2.1.1',
          blocks: [
            ['p', '**A Kip you can work from, and alarms you can hear.**'],
            ['cards', [
              ['kip', 'Work from desktop Kip', 'Search, Task and Note in his round menu open Spotlight over your desktop. Drop text, a link or a picture on him to save it as a task or a journal line.'],
              ['keyboard', 'Change any shortcut', '{ui:Manage Shortcuts…} under **General** in Settings. Four of them can also work from any app.'],
              ['gear', 'Tidier Settings', 'Settings is grouped into sections, with buttons at the top to jump between them.'],
              ['timer', 'New alarm sounds', 'Six new tones, an **Alarm Volume** slider and a {ui:Preview} button in the Pomodoro window.'],
            ]],
            ['list', [
              'Kip\'s **Timer** takes a custom number of minutes, and **Tuck away** is in his round menu.',
              'Tucked away, Kip only comes out for a class about to start, an exam, or a timer ending.',
              'Kip\'s three keys work from any app: pop him out or dock him, open his round menu, and tuck him away.',
            ]],
            ['keys', [['kip.toggle', 'Pop Kip out or dock him'], ['kip.menu', 'Open Kip\'s round menu']]],
            ['p', 'More in [[kip]], [[keyboard-shortcuts]] and [[pomodoro]].'],
          ],
        },
        {
          id: 'v2-1-0',
          title: 'Version 2.1.0',
          blocks: [
            ['p', '**Notes that quiz you back.** This release brought PolyNotebooks into Study Hub.'],
            ['cards', [
              ['notebook', 'PolyNotebooks', 'Notebooks, pages and a daily journal under **Study Hub**, saved as plain Markdown files on your computer. See [[notebooks]].'],
              ['cards', 'Cards in your notes', 'Lines like `front :: back` or `{{answer}}` become flashcards that stay in step with the note. See [[notebook-cards]].'],
              ['link', 'Links and embeds', '`[[page links]]`, linked references, `#tags` and embedded pages tie your notes together. See [[journal-links]].'],
              ['export', 'PDF and .polynote', 'Print a page or a deck to PDF offline, or move notes to another computer as a `.polynote` file.'],
            ]],
            ['list', [
              'Study Hub gained an **Overview** tab, and the practice tab became **Decks**.',
              '{ui:Keep Offline} became a button beside each Moodle course title. See [[offline-vault]].',
              '`+note` in Spotlight adds a line to today\'s journal, and course codes become tags.',
              'AI Integration & MCP moved to 10 tools. Moodle is read-only to assistants, and they reach an existing note or deck only through its {ui:Copy ID}. See [[ai-mcp]].',
            ]],
            ['launch', [['+note ', 'Write in today\'s journal']]],
            ['open', 'study', 'Open Study Hub', 'notes'],
          ],
        },
        {
          id: 'updating',
          title: 'Getting the newest version',
          blocks: [
            ['p', 'PolyKit does not update itself. Download the installer for your system from the **Releases** page of PolyKit\'s GitHub project and run it over the version you have. Your notes, tasks, decks and settings are kept.'],
            ['warn', 'On a Mac with the menu bar item on, quit PolyKit with **Quit** in its menu bar menu before you replace the app.'],
          ],
        },
      ],
      related: ['welcome', 'spotlight', 'kip', 'notebooks'],
    },
  ]);
})(typeof window !== 'undefined' ? window : globalThis);

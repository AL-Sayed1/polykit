// Docs pages: Get started. Format: src/shared/helpDocs.js.
(function attachHelpPagesStart(pkRoot) {
  'use strict';
  const Docs = pkRoot.PolyKitHelpDocs || require('../../../../shared/helpDocs.js');
  const Views = pkRoot.PolyKitViews || require('../../../../shared/views.js');
  const Shortcuts = pkRoot.PolyKitShortcuts || require('../../../../shared/shortcuts.js');
  const TAB_KEY_RANGE = `key:Mod+1–${Shortcuts.PAGE_KEY_COUNT}`;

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
            ['p', 'Every feature has its own page. Pick one below, or search for anything with the docs search.'],
            ['map'],
          ],
        },
        {
          id: 'first-keys',
          title: 'Keys worth learning first',
          blocks: [
            ['p', 'Click a key to try it right now.', { web: 'These are the keys PolyKit starts with. Each one can be changed in [[keyboard-shortcuts|Settings]].' }],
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
              'In Settings, open **Calendar**. **Class Timetable** is the first card.',
              'Press {ui:Set Up Timetable…}, then {ui:Add Your First Class}. Give it a code and a name, pick its days, its start and end time and the room, then press {ui:Save}. Use {ui:+ Another Time} for a class that meets at different times.',
              'Add the rest with {ui:+ Add Class}. Each class is one line in the list; {ui:Edit} changes it and **✕** removes it. Press {ui:Done} when you are finished.',
              'Pick your **Weekend** and the day your **Week starts on**, so the week grid shows the days you have classes on. **Automatic** follows your computer\'s region (Friday & Saturday in Bahrain, for example).',
            ]],
            ['p', 'Every change is saved straight away, and you can open the list again any time with {ui:Edit Timetable…}, or from {ui:Edit Timetable} in the {ui:•••} menu on Today. Your timetable shows on Today, in the Calendar and in Kip\'s reminders, and your class alerts use it too.'],
            ['tip', 'An addon for your campus can fill the timetable in for you from your student portal. The card then says where it came from.'],
          ],
        },
        {
          id: 'check',
          title: 'Check that it worked',
          blocks: [
            ['p', 'The chips at the bottom of the sidebar show your connections at a glance: **Moodle Live** or **Moodle Offline**, plus a chip for each addon that signs in somewhere.'],
            ['p', 'PolyKit refreshes Moodle by itself while you are signed in. To refresh now, choose {ui:Sync All} at the top right or press {kbd:general.sync}. It updates Moodle, your timetable, Tasks, your calendar feeds and any addon that syncs, in one go.'],
            ['keys', [['general.sync', 'Refresh Moodle, your timetable and your feeds']]],
          ],
        },
        {
          id: 'sign-out',
          title: 'Sign out or switch accounts',
          blocks: [
            ['table', ['Button', 'Where', 'What it removes'], [
              ['{ui:Sign Out}', 'Moodle card in Accounts', 'Your Moodle token and the Moodle data PolyKit kept.'],
              ['{ui:Clear All}', 'Class Timetable card in Calendar', 'The timetable you typed in or an addon saved.'],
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
            ['p', 'Everything in PolyKit lives in six workspaces, listed down the sidebar under **Workspace**. Click one to open it, or press {key:Mod+1} for the first, {key:Mod+2} for the second and so on.'],
            ['table', ['Workspace', 'What is there'], [
              ['Today', 'Your day at a glance: classes, deadlines, Kip and your focus timer.'],
              ['Tasks', 'Your own tasks and exams.'],
              ['Calendar', 'Tasks, your timetable, Moodle deadlines and the calendar feeds you add.'],
              ['Moodle', 'Courses, files, assignments, quizzes and grades.'],
              ['Study Hub', 'PolyNotebooks, flashcard decks and your daily review.'],
              ['AI Integration & MCP', 'Connect an AI assistant to your coursework.'],
            ]],
            ['p', 'Small counters keep you posted: **Tasks** shows how many tasks are still open, and **Moodle** how much is due this week.'],
            ['p', 'Pages that addons add join the list after these. You can put the pages in any order, or take out the ones you never use, from Today\'s Customize mode. See [[today-board#sidebar|Arrange the sidebar]].'],
            ['p', 'Settings and these docs sit at the very bottom of the sidebar, next to your account card.'],
          ],
        },
        {
          id: 'keyboard',
          title: 'Move with the keyboard',
          blocks: [
            ['keys', [
              [TAB_KEY_RANGE, 'Open the page in that place in the sidebar'],
              ['nav.prevTab', 'Previous sidebar page'],
              ['nav.nextTab', 'Next sidebar page'],
              ['nav.spotlight', 'Search for anything with Spotlight'],
              ['nav.sidebar', 'Collapse or expand the sidebar'],
            ]],
            ['p', 'The number keys follow the sidebar as you have arranged it, so they always match what you see. The previous and next keys go round the sidebar\'s pages in order and wrap at the ends.'],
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
              'Or drag the sidebar\'s right edge to make it wider or narrower.',
            ]],
            ['p', 'To make everything bigger or smaller, zoom the whole app. The same control sits in Settings under **Appearance**.'],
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
            ['p', 'With {ui:Keep Running in Background} on, which it is to start with, closing the window keeps PolyKit running. {os:Find it again in the system tray, whose menu also has **Pomodoro Timer**, **Refresh** and **Quit PolyKit**.|Turn on **Menu Bar Item** in Settings to see your next class or deadline in the menu bar, and use **Quit** in that menu to close PolyKit fully.}'],
            ['open', 'settings', 'Open Settings'],
          ],
        },
      ],
      related: ['spotlight', 'keyboard-shortcuts', 'setup', 'settings'],
    },
  ]);
})(typeof window !== 'undefined' ? window : globalThis);

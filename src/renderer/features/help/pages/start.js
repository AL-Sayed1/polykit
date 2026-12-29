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
      summary: 'Your classes, notes, flashcards, focus sessions, and optional course addons in one app made by students, for students. Here is everything it can do, and how to get the most out of each part.',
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
              ['general.sync', 'Refresh your timetable and addons', 'help-key-sync'],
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
      kicker: 'Addons and your timetable',
      guide: 'Add your timetable first; install a course addon to sync courses.',
      icon: 'key',
      summary: 'Add your weekly class timetable and optionally install a course addon (such as Moodle or Canvas) for courses and deadlines. Your sign-ins stay on your computer.',
      open: { view: 'settings', label: 'Open Settings' },
      keywords: ['login', 'sign in', 'moodle', 'canvas', 'lms', 'marketplace', 'url', 'site', 'address', 'token', 'accounts', 'connect', 'username', 'password', 'sign out', 'timetable', 'schedule', 'classes', 'weekend'],
      sections: [
        {
          id: 'what',
          title: 'What you can connect',
          blocks: [
            ['p', 'PolyKit works with any course site. Add your timetable right away, and install a course addon (like **Moodle** or **Canvas**) from the addon store whenever you want courses, deadlines, and files synced. When no course addon is installed or connected, Today shows a one-click prompt that opens the marketplace pre-filtered to **LMS**.'],
            ['cards', [
              ['book', 'Course addons', 'Install an addon for your course site (such as Moodle or Canvas) to bring courses, files, assignments, quizzes, and grades into PolyKit.'],
              ['calendar', 'Class Timetable', 'The classes you take each week, with times and rooms. You type it in once in Settings, or an addon for your campus fills it in for you.'],
              ['puzzle', 'Campus Addons', 'Extra features for your campus, such as a portal sign-in, more pages or Today cards. See [[addons|Addons]].'],
            ]],
            ['note', 'You can skip any of them. Tasks, the Calendar, PolyNotebooks, Study Hub decks and the Pomodoro timer all work without an account.'],
          ],
        },
        {
          id: 'moodle',
          title: 'Connect a course addon',
          blocks: [
            ['steps', [
              'When no course addon is installed, press {ui:Browse Course Addons} on the Today onboarding banner (or in Settings → **Accounts**) to open the addon store on its course addons.',
              'Install your course addon (for example, **Moodle** or **Canvas**).',
              'Open Settings → **Accounts**, or click the connection chip at the bottom of the sidebar.',
              'Each addon asks for what its site needs: your site address, then a sign-in or an access token. Its own Help pages show where to find them.',
            ]],
            ['note', 'PolyKit core ships with zero sign-ins of its own. Some universities sign in through SSO — a campus addon can register its own sign-in method with the course addon.'],
            ['facts', [
              ['Course site password', 'Used once, never saved'],
              ['Course site token', 'Stored locally via addon secrets'],
              ['Access scope', 'Your own account only'],
            ]],
          ],
        },
        {
          id: 'timetable',
          title: 'Add your class timetable',
          blocks: [
            ['steps', [
              'In Settings, open **Calendar**. **Class Timetable** is the first card.',
              'Press {ui:Set Up Timetable…}, then {ui:Add Your First Class}. Give it a code and a name, pick its days, its start and end time and the room, then press {ui:Save}. Use {ui:+ Another time} for a class that meets at different times.',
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
            ['p', 'The chips at the bottom of the sidebar show each installed course or campus addon and its current state (for example, **Connected**, **Not connected**, or **Token expired**). With no course addon installed, no status chip is shown.'],
            ['p', 'Connected course addons refresh by themselves while you are signed in. To refresh now, choose {ui:Sync All} at the top right or press {kbd:general.sync}. It updates your connected courses, timetable, Tasks, calendar feeds and any addon that syncs, in one go.'],
            ['keys', [['general.sync', 'Refresh connected accounts, timetable and feeds']]],
          ],
        },
        {
          id: 'sign-out',
          title: 'Sign out or switch accounts',
          blocks: [
            ['table', ['Button', 'Where', 'What it removes'], [
              ['{ui:Sign Out}', 'Course card in Accounts', 'Your saved sign-in and cached data for that course addon.'],
              ['{ui:Clear All}', 'Class Timetable card in Calendar', 'The timetable you typed in or an addon saved.'],
              ['{ui:Clear All Credentials}', 'Storage & Data', 'Every sign-in, addon sign-ins included, and the token your AI assistant uses to reach PolyKit.'],
            ]],
            ['p', 'Each one asks before it does anything. Your notes, tasks and Study Hub decks are always kept. To use a different account, clear the old one and sign in again.'],
            ['p', 'Exactly how each sign-in is stored is on [[privacy|Privacy and safety]].'],
          ],
        },
      ],
      related: ['privacy', 'addons', 'navigating'],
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
              ['Tasks', 'Your own tasks, your exams and the work your courses set.'],
              ['Calendar', 'Tasks, your timetable, coursework deadlines from course addons and the calendar feeds you add.'],
              ['Course addons', 'Optional pages like Moodle or Canvas for courses, files, assignments, quizzes and grades.'],
              ['Study Hub', 'PolyNotebooks, flashcard decks and your daily review.'],
              ['AI Integration & MCP', 'Connect an AI assistant to your coursework.'],
            ]],
            ['p', 'Small counters keep you posted: **Tasks** shows how many are for today, and installed course addons can show how much is due this week.'],
            ['p', 'Pages that addons add join the list after these. You can put the pages in any order, or take out the ones you never use, from Today\'s Customize mode. See [[today-board#sidebar|Arrange the sidebar]].'],
            ['p', '{ui:Settings}, {ui:Addons} and these docs sit at the very bottom of the sidebar, under your account card. {ui:Addons} opens the [[addons|Addon Store]], and a dot on it means addon updates wait.'],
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
              ['repeat', 'Sync', 'Refreshes your timetable, Tasks, calendar feeds and any connected addon that syncs. Point at it to see when you last synced.'],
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
            ['p', 'Under **Web Links**, the sidebar opens your favorite web portals in your normal browser — including any links added by connected addons (such as **Moodle Web**, **Canvas Web**, or **Registration Portal**). The section hides itself automatically when empty, and you can add, edit, reorder, or remove links from Today\'s {ui:Customize} mode. PolyKit does not sign in there for you.'],
            ['p', 'The account card at the bottom shows your active name, initials, and a connection chip for each addon that signs in somewhere. Click any chip to sign in, or to manage it once you are connected.'],
            ['p', 'With {ui:Keep Running in Background} on, which it is to start with, closing the window keeps PolyKit running. {os:Find it again in the system tray, whose menu also has **Pomodoro Timer** and **Refresh**.|Click its Dock icon to open the window again. Turn on **Menu Bar Item** in Settings to see your next class or deadline in the menu bar.}'],
            ['p', '{os:To end it, choose **Quit PolyKit** in that menu.|Quitting with Command+Q or from the Dock closes the app and leaves PolyKit in the background, so notifications and the AI server go on. On macOS 27 its Dock icon stays with a faded dot. Click it to open PolyKit again, or right-click it and choose **Stop Running in Background**. Before macOS 27, look for it in the menu bar, whose menu has the same command. **Quit PolyKit Completely**, in the PolyKit menu and the menu bar, ends it in one go.}'],
            ['open', 'settings', 'Open Settings'],
          ],
        },
      ],
      related: ['spotlight', 'keyboard-shortcuts', 'setup', 'settings'],
    },
  ]);
})(typeof window !== 'undefined' ? window : globalThis);

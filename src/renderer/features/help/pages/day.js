// Docs pages: Your day (Today, Kip, Pomodoro, Tasks, Calendar). Format: src/shared/helpDocs.js.
(function attachHelpPagesDay(pkRoot) {
  'use strict';
  const Docs = pkRoot.PolyKitHelpDocs || require('../../../../shared/helpDocs.js');

  Docs.addPages([
    {
      id: 'today-board',
      group: 'day',
      title: 'The Today board',
      kicker: 'Your home screen',
      guide: 'In Customize, drag a card to move it, or pull its corner to resize it.',
      icon: 'grid',
      summary: 'Today puts your next class, deadlines, tasks and study queue on one board of cards. Move them, resize them, add more from the widget shelf, and keep only what helps you.',
      open: { view: 'dashboard', label: 'Open Today' },
      hero: { showcase: 'today-bento', caption: 'In customize mode, drag a card to a new spot and the others make room once you let go. Then add a card from the widget shelf.' },
      keywords: ['dashboard', 'bento', 'home', 'customize', 'layout', 'arrange', 'resize', 'shelf', 'reset', 'sidebar', 'reorder', 'pages'],
      sections: [
        { id: 'glance', title: 'Your day at a glance', blocks: [
            ['p', 'Today is the first thing you see when PolyKit opens. It is a board of cards, and each card answers a question you would otherwise go and look up: what is next, what is due, and what to study.'],
            ['cards', [
              ['calendar', 'Class Timetable', 'Your week of classes. Today\'s column, the time and your next class stand out.'],
              ['arrowRight', 'Your Day', 'Classes, tasks and reminders in order, with the free time between them.'],
              ['check', 'Quick Tasks', 'Add a task in one line and tick off what is done.'],
            ]],
            ['p', 'Kip, your next exam and your notes are there from the start too. A course addon adds cards for deadlines, new files and announcements below them. Every card can move, grow, shrink or go, and more wait in {ui:Customize}, such as the week ahead and a big countdown to your next class.'],
            ['keys', [['nav.page1', 'Open Today']]],
        ] },
        { id: 'customize', title: 'Rearrange it', blocks: [
            ['steps', [
              'On Today, click {ui:Customize} at the top. Every card shows its name, and the widget shelf opens along the bottom.',
              'Drag a card to move it. An outline shows where it will land, and the other cards only shift once you let go.',
              'Drag the handle in a card\'s corner to make it bigger or smaller.',
              'Click {ui:Done} when it looks right. Leaving Today finishes too.',
            ]],
            ['p', 'A card keeps exactly the place and size you give it, also while it has nothing to show. Only a window too narrow for the page puts cards closer together, and your own arrangement comes back with the room.'],
            ['showme', 'today-customize', 'Show me Customize on Today'],
            ['try', 'bento-play', 'A small board in customize mode. Move a card, pull its corner to resize it, or bring one in from the shelf. Your real Today board stays as it is.'],
            ['p', 'Every card has {ui:Remove}, and you can always add it back from the shelf. Cards with options also show {ui:Settings}, and some can {ui:Share} themselves with a classmate.'],
            ['showcase', 'bento-resize', 'Drag the corner handle and the outline snaps a row at a time. Let go, and the card grows while the cards below it step down to make room.'],
            ['tip', 'Changed your mind halfway through a move? Press {key:Escape} and the card glides back to where it was.', 'Take back a move'],
        ] },
        { id: 'add', title: 'Add cards from the shelf', blocks: [
            ['p', 'While you customize, the shelf at the bottom holds every card you can add, sorted into tabs: {ui:Overview}, {ui:Schedule}, {ui:Coursework}, {ui:Study & focus}, {ui:Tools} and {ui:Made by AI}. The {ui:Sidebar} tab holds pages you took out of the sidebar.'],
            ['list', [
              'Pull a card from the shelf to the exact spot you want it.',
              'Or press its {ui:Add} button, and it takes the first free space.',
              '{ui:Sticky note}, {ui:Course links} and {ui:Web page} can be added as many times as you like.',
            ]],
            ['p', 'See [[today-widgets]] for what every card shows.'],
            ['note', 'Widgets that an AI assistant builds for you wait on the {ui:Made by AI} tab. They never appear on the page by themselves. More in [[ai-widgets]].'],
        ] },
        { id: 'share', title: 'Share a card with classmates', blocks: [
            ['steps', [
              'In {ui:Customize}, click {ui:Share} on the card. PolyKit saves it as a small {ui:.pkwidget} file in your Downloads folder.',
              'Send the file the way you send anything else, such as a group chat or email.',
              'Your classmate double-clicks the file or drops it on their Today page. The download arrow on the shelf in {ui:Customize} opens one too.',
            ]],
            ['p', 'A Web page card opens in its settings so they can check the address before it goes on the page. A card made by AI arrives marked {ui:Shared widget} and runs nothing until they look at what it asks for and press {ui:Allow}.'],
            ['note', 'Only the card travels. Your timetable, tasks and anything else it shows on your page stay on your computer.'],
        ] },
        { id: 'keyboard', title: 'Arrange it with the keyboard', blocks: [
            ['p', 'In customize mode, press Tab to move from card to card. Then, on the card in focus:'],
            ['table', ['Keys', 'What happens'], [
              ['Arrow keys', 'Move the card. Up and down hop past the card next to it.'],
              ['Shift and an arrow key', 'Resize the card.'],
              ['{key:Delete} or {key:Backspace}', 'Remove the card.'],
              ['{key:Escape}', 'Put the card back where it was when you reached it.'],
            ]],
        ] },
        { id: 'sidebar', title: 'Arrange the sidebar & Web Links', blocks: [
            ['p', 'Customize mode also lets you arrange the pages and **Web Links** in the sidebar, including pages and links that addons add. When no Web Links are visible, the **Web Links** header hides itself automatically.'],
            ['list', [
              'Drag a page up or down the sidebar to move it.',
              'Press the small cross on a page to take it out of the sidebar. It waits in the {ui:Sidebar} tab of the shelf, and {ui:Add} puts it back.',
              'Under **Web Links**, click {ui:+ Add} to add a custom link (bare domains like `google.com` work automatically, with a searchable **Icons** and categorized **Emojis** picker) or restore a link from your installed addons. Drag links up or down to reorder them just like Workspace pages, or use the edit and remove buttons.',
              '{ui:Today} and the bottom row ({ui:Settings}, {ui:Addons} and Help) stay where they are, so you can always find your way back.',
            ]],
            ['p', '{kbd:nav.page1} to {kbd:nav.page9} follow the order you choose: the first key opens the first page in the sidebar, the second key the second, and so on. A page you take out is still in Spotlight.'],
            ['table', ['Keys', 'What happens'], [
              ['{key:Alt+Up} or {key:Alt+Down}', 'Move the page in focus up or down.'],
              ['{key:Delete} or {key:Backspace}', 'Take the page in focus out of the sidebar.'],
            ]],
        ] },
        { id: 'reset', title: 'Start over', blocks: [
            ['p', 'Cards float up to fill any gap, and your layout saves itself as you go, so there is nothing to tidy or save.'],
            ['p', 'Want a clean slate? Click {ui:Reset layout} on the shelf and confirm. Every card goes back to its first place, cards you added are taken off the page, and the sidebar\'s pages go back to their first order.'],
            ['open', 'dashboard', 'Customize Today'],
        ] },
      ],
      related: ['today-widgets', 'kip', 'ai-widgets'],
    },
    {
      id: 'today-widgets',
      group: 'day',
      title: 'Today widgets',
      kicker: 'What each tile shows',
      icon: 'widget',
      summary: 'Every card you can place on Today, from your timetable and tasks to coursework updates, sticky notes and the Pomodoro dial, and how to get the most from each.',
      open: { view: 'dashboard', label: 'Open Today' },
      keywords: ['widget', 'tile', 'schedule', 'stat cards', 'timetable', 'alternating', 'week a', 'week b', 'odd', 'even', 'holiday', 'term', 'friend', 'compare', 'sticky note', 'web page', 'chat'],
      sections: [
        { id: 'overview', title: 'Overview and schedule', blocks: [
            ['p', 'Click {ui:Customize} on Today to open the widget shelf. Here is what each card does, tab by tab.'],
            ['table', ['Card', 'What it gives you'], [
              ['Up Next', 'Your next class and your next deadline, with a live countdown. Buttons open the assignment brief, or copy an AI prompt for it. With nothing coming up it says **All Caught Up**.'],
              ['Your Day', 'Today hour by hour: classes, events, tasks due and reminders, with the free time between them. Tick a task off here, or press {ui:Focus} to start a focus session in a free hour. What can be done at any time and the first things of tomorrow follow below.'],
              ['Week Ahead', 'Seven days from today with their classes, deadlines and exams. The plus on a day adds a task for it, and a task dragged onto another day moves there. A day opens in [[calendar|Calendar]].'],
              ['Stat Cards', 'Three quick numbers: your classes, and how much is due within 48 hours and this week (coursework and your own tasks). It waits on the shelf until you add it. Addons can add numbers of their own.'],
              ['Kip', 'Your desk buddy, who reacts to your day. See [[kip]].'],
              ['Class Timetable', 'Your week of classes, without the weekend days you picked in Settings unless you have a class then. The next class is framed and named above, with its room, and a line marks the time. The corners button shows the whole week large, and {ui:•••} has the rest.'],
              ['Month calendar', 'A month of tasks, classes, deadlines and calendar feeds. Click a day to open it in [[calendar|Calendar]].'],
            ]],
        ] },
        { id: 'coursework', title: 'Coursework', blocks: [
            ['table', ['Card', 'What it gives you'], [
              ['Upcoming Deadlines & Quizzes', 'What is due next, assignments and quizzes. Click the star on an assignment to pin it.'],
              ['Pinned Assignments', 'The assignments you pinned, in one strip.'],
              ['Coursework Updates', 'New slides, grades and activity from your connected course addons in the last 7 days, or since you last pressed {ui:Mark Seen}.'],
              ['Recent Announcements', 'The newest posts from your courses.'],
              ['Course links', 'The courses you choose, each with {ui:Open} and {ui:Vault folder} for its offline files.'],
              ['Starred', 'Your starred courses and pinned assignments in one place.'],
            ]],
            ['p', 'These cards need a course addon. When you add your first one, PolyKit puts the cards below the rest of a page you never arranged, and asks you first on a page you did. If the addon goes, a card you placed stays and says what it waits for.'],
            ['note', 'Installed course addons add their own Coursework cards to the shelf — for example **Moodle Quick Chat** (from the Moodle addon) and **Canvas Grades**, **Canvas Inbox** and **Canvas Planner & To-Do** (from the Canvas course addon).'],
            ['tip', 'Add {ui:Course links} more than once: one card for this week\'s hardest courses, another for the rest.'],
        ] },
        { id: 'focus-tools', title: 'Study, focus and tools', blocks: [
            ['table', ['Card', 'What it gives you'], [
              ['Study Hub', 'Cards due today and your decks. The button reviews everything due, or lets you practise when nothing is. Click a deck to study just that one.'],
              ['Quick Review', 'The cards due today, one at a time, answered right on Today. A card that needs more room opens in the Study Hub.'],
              ['Next Exam', 'Days until your next exam, how many of its cards you know, and a button to study the rest. It counts the decks linked to the exam, or else those of its course. **2 new a day to see them all** shares the cards you have not seen yet out over the days before the exam.'],
              ['Pomodoro', 'A focus dial with round markers, 15, 25 and 50 minute presets, and how many sessions you finished today. See [[pomodoro]].'],
              ['Quick Tasks', 'Type a line like `quiz tomorrow 8pm` and press Enter. As many of your next tasks as fit sit below, ready to tick off or to drag onto a day in Week Ahead. {ui:Details} opens the full task form with what you typed.'],
              ['Notes', 'Type a line and it goes into today\'s journal. Below it are the pages you worked on last. See [[notebooks]].'],
              ['Sticky note', 'A note that saves as you type. Add as many as you like.'],
              ['Web page', 'Any https page you trust, such as a playlist or a shared timetable, right on Today. Paste a normal link: YouTube, Vimeo, Spotify and Google Docs links turn into players by themselves. Turn on {ui:Seamless mode} for a page that fills the card edge to edge.'],
            ]],
        ] },
        { id: 'weeks', title: 'Alternating weeks, term dates and holidays', blocks: [
            ['p', 'Some classes only run every other week. Open {ui:•••} on the timetable, choose {ui:Edit Timetable}, then {ui:More options} under your classes. Turn on only what you need.'],
            ['steps', [
              'Turn on {ui:Alternating weeks}, and say which one {ui:This week is}. {ui:Rename the weeks} if your school calls them something else, such as Odd and Even.',
              'Click {ui:Save}, then edit each class that does not run every week and choose its weeks.',
            ]],
            ['p', '{ui:Term dates} and {ui:Holidays} are in the same place. On days without classes, Today, Calendar and Kip leave them out, and no class alert goes off.'],
            ['p', 'After a week off, some schools carry on with the next week and others skip one. A holiday that covers a whole week asks which one yours does.'],
            ['p', 'Today says which week it is beside the card\'s title, and Calendar says it beside the dates.'],
          ] },
        { id: 'friend', title: 'Compare timetables with a friend', blocks: [
            ['p', 'The {ui:•••} menu on your timetable holds {ui:Export PNG}, {ui:Compare Friend}, {ui:Refresh Timetable} and {ui:Edit Timetable}. Compare Friend is the fastest way to find time to meet up.'],
            ['steps', [
              'Open {ui:•••} on the timetable and choose {ui:Compare Friend}.',
              'To share yours, choose {ui:Copy .polysched JSON} or {ui:Save .polysched File} and send it to your friend.',
              'To compare, type your friend\'s name, paste their JSON or use {ui:Load File}, then click {ui:Compare on Grid}.',
            ]],
            ['p', 'Their classes appear as dashed blocks over yours. A bar underneath lists the classes you share and the gaps when you are both free. {ui:Clear Overlay} takes their timetable off again.'],
            ['note', 'A .polysched file holds only the term, days, times, course codes, titles and rooms. There is no student ID, grade or attendance in it.', 'What you share'],
            ['tip', '{ui:Export PNG} saves a clean picture of your class week, ready for a wallpaper or a group chat.'],
        ] },
        { id: 'notes-web', title: 'Sticky notes and web pages', blocks: [
            ['p', 'Click a sticky note to write in it. It saves as you type, and understands a little formatting:'],
            ['list', [
              '`**bold**` and `*italic*`, and backticks for code.',
              'A line starting with `#` becomes a heading.',
              '`- ` starts a bullet, and `- [ ] ` a checkbox.',
            ]],
            ['p', 'For a web page, add the card, then click {ui:Settings} on it while you customize. Paste the address, give it a title if you like, and pick how often it reloads.'],
            ['warn', 'The first time you add a site, PolyKit asks you to approve it. Some websites refuse to be shown inside other apps and stay blank. For those, use {ui:Open in browser}.'],
        ] },
        { id: 'ai', title: 'Cards made by AI', blocks: [
            ['p', 'If you connect an AI assistant, it can build a card just for you, like a countdown to your next exam. New ones wait on the {ui:Made by AI} tab of the shelf, and none of their code runs until you add the card and press {ui:Approve}. The full story is in [[ai-widgets]].'],
        ] },
      ],
      related: ['today-board', 'ai-widgets', 'calendar', 'pomodoro'],
    },
    {
      id: 'kip',
      group: 'day',
      title: 'Kip',
      kicker: 'Your desk buddy',
      guide: 'Psst: you can drag me out of my card and onto your desktop. Give it a try!',
      icon: 'kip',
      summary: 'Kip is the little TV who lives on your Today board. He keeps an eye on your classes and deadlines, keeps you company through focus sessions, and can hop out of his card to live on your desktop.',
      open: { view: 'dashboard', label: 'Say hi on Today' },
      hero: { showcase: 'kip-dragout', caption: 'Pull Kip out of his card and he lands on your desktop. Throw him, pet him, and click him for quick actions.' },
      keywords: ['companion', 'pet', 'crt', 'tv', 'desktop', 'petals', 'drag', 'dock', 'tuck', 'mascot', 'channel', 'dial', 'sound', 'bubble', 'reminder', 'fox', 'kit'],
      sections: [
        {
          id: 'meet',
          title: 'Meet Kip',
          blocks: [
            ['p', 'Kip sits at his desk in his card on Today. He reads the same things PolyKit already knows about your week, and his face and speech bubble change to match. Nothing he says comes from the internet: it is all worked out on your computer.'],
            ['cards', [
              ['calendar', 'Classes', 'He tells you when a class is close, with the room and a button to your timetable.'],
              ['check', 'Deadlines', 'An exam coming up or work due soon goes to the front of his mind.'],
              ['cards', 'Study queue', 'When Study Hub cards are due, he asks for a review.'],
              ['timer', 'Focus', 'During a Pomodoro his screen turns into the timer and he keeps quiet.'],
            ]],
            ['p', 'The four drawers under his desk are shortcuts. They start or pause a focus session, start a review, open your tasks, and open what comes next.'],
          ],
        },
        {
          id: 'messages',
          title: 'What he tells you',
          blocks: [
            ['p', 'Most of what he says is small talk and goes away by itself. Something that matters stays up: an exam, work that is due, a class about to start, or a timer that is done. Close it with its ✕ or one of its buttons, and he leaves it at that for the day.'],
            ['p', 'Until you close it, it comes back after he has said something else, and after a restart if it is still true. He keeps it to himself while you focus and while he is tucked away.'],
            ['note', 'The {ui:Timetable} button goes to your timetable on Today. If you took that card off the board, the button says {ui:Calendar} and opens the day there.'],
          ],
        },
        {
          id: 'channels',
          title: 'Change the channel',
          blocks: [
            ['p', 'He is a TV, so his screen does more than make faces. Click the big dial on his front to change the channel, or point at it and scroll. With the keyboard, move to him with Tab and press the left and right arrow keys.'],
            ['table', ['Channel', 'What is on'], [
              ['Kip', 'His face. Click him to say hello.'],
              ['Timer', 'Your Pomodoro and any countdown. Click to start a focus session.'],
              ['Next up', 'Your next class, exam and deadline. Click for the next one.'],
              ['Cards', 'How many cards are due. Click to start a review.'],
            ]],
            ['p', 'More channels unlock as he levels up: a fireplace, a fish tank you can feed, a sketchpad on his glass, a round of Pong, and a trip through space. If something needs you, he turns back by himself.'],
          ],
        },
        {
          id: 'desk',
          title: 'Play with his desk',
          blocks: [
            ['p', 'Almost everything around him does something when you click it: the lamp, the tape player, the mug, the plant, the window. So does he: bend an antenna, flick his tassel, or press the small button on his front to change the colour of his screen. Then go and find the rest yourself.'],
            ['p', 'His sounds start switched off. The speaker button at the top of his card turns them on.'],
            ['p', 'Press the tape player for music, and press it again to stop. The music also stops when you open another page, minimize or close PolyKit, or turn his sounds off.'],
            ['tip', 'The room has a few secrets. The {ui:Levels} shelf in his wardrobe has a hint for each one.', 'Look around'],
          ],
        },
        {
          id: 'desktop',
          title: 'Take him out onto your desktop',
          blocks: [
            ['p', 'Kip can leave his card and live on your desktop, on top of your other windows, and your clicks pass straight through everywhere except Kip himself. While you use another app he keeps quiet, and answers only when you click or pet him.'],
            ['steps', [
              'Press on Kip in his card and drag. He pops out under your pointer.',
              'Carry him anywhere and let go. He drops to the bottom of your screen and lands on his feet.',
              'His desk on Today stays as it is, with a {ui:Bring him home} button in his place.',
            ]],
            ['p', 'You can also press {kbd:kip.toggle}, use {ui:Pop Out Kip} in the {os:tray menu|menu bar}, or open the menu at the top right of his card.'],
            ['tip', 'He remembers where you left him, his size, and whether he was tucked away. If he was out when you quit, he comes back out the next time PolyKit starts.'],
          ],
        },
        {
          id: 'throw',
          title: 'Throw him, pet him, tuck him away',
          blocks: [
            ['cards', [
              ['spark', 'Throw', 'Drag him and let go with some speed. He flies, bounces off the floor and the screen edges, and lands. Throw him hard and he sees stars for a moment.'],
              ['kip', 'Hang on', 'Let go slowly right next to the left or right side of the screen and he holds on to the edge, legs dangling.'],
              ['gift', 'Pet', 'Rub your pointer back and forth over him, without clicking. Hearts float up.'],
              ['arrowRight', 'Tuck', 'Double-click him to tuck him behind the side of the screen, left or right. Point at him and he peeks out.'],
            ]],
            ['p', 'Left alone he wanders: every so often he walks along the bottom of your screen, waves or hops. His eyes follow your pointer, and after a while with nothing to do he watches one of his channels or dozes off.'],
            ['p', 'Right-click him for the size ring: {ui:Small}, {ui:Normal} or {ui:Large}, plus {ui:Dock}.'],
          ],
        },
        {
          id: 'petals',
          title: 'Quick actions around him',
          blocks: [
            ['p', 'Click Kip once, or press {kbd:kip.menu} from anywhere, and a ring of buttons opens around him. Pick one with the pointer, or press its number. Click him again to close it.'],
            ['table', ['Button', 'What it does'], [
              ['Task', 'Opens a one-line field. Type the task and press Enter, and Kip tells you it is saved to your tasks.'],
              ['Note', 'The same quick field, for a note to your journal.'],
              ['Focus', 'Opens the focus panel. While a session runs it becomes Pause or Resume, with the time left.'],
              ['Timer', 'A quick countdown, for tea or a power nap.'],
              ['Colour', 'Picks a colour from anywhere on your screen and copies it.'],
              ['Search', 'Opens Spotlight, so you can jump anywhere in PolyKit.'],
              ['Study', 'Opens the Study Hub. It shows how many cards are due.'],
              ['Tuck', 'Tucks him behind the side of the screen. It reads Come out when he is tucked.'],
            ]],
            ['tip', 'In the ring, the arrow keys move between the buttons and Esc closes it.'],
          ],
        },
        {
          id: 'drop',
          title: 'Hand him things',
          blocks: [
            ['p', 'Drag some text, a web link or a picture from another app and drop it on Kip. A small {ui:Keep this} panel offers {ui:Add to Today\'s Journal} or {ui:Create Task}.'],
            ['note', 'He only takes text, web links and pictures. Files and folders are politely refused.'],
          ],
        },
        {
          id: 'dock',
          title: 'Bring him home',
          blocks: [
            ['list', [
              'Drag him back onto his card on Today.',
              'Click {ui:Bring him home} on his card.',
              'Use the {ui:Dock} button in his size ring (right-click him).',
              'Press {kbd:kip.toggle} again.',
            ]],
            ['p', 'Closing PolyKit\'s main window puts him away too, but he remembers that he was out.'],
          ],
        },
        {
          id: 'keys',
          title: 'Kip shortcuts',
          blocks: [
            ['keys', [
              ['kip.toggle', 'Pop Kip out, or dock him back'],
              ['kip.menu', 'Open his quick actions'],
              ['kip.tuck', 'Tuck him away, or bring him out'],
            ]],
            ['p', 'These three work even when PolyKit is in the background. You can change them in [[keyboard-shortcuts]].'],
          ],
        },
      ],
      related: ['kip-levels', 'pomodoro', 'today-board'],
    },
    {
      id: 'kip-levels',
      group: 'day',
      title: 'Kip\'s levels and looks',
      kicker: 'XP, unlocks and his wardrobe',
      icon: 'trophy',
      summary: 'Everything you do in PolyKit earns Kip XP. As he levels up he gets new things to wear, new channels, new places to live and things for his desk.',
      open: { view: 'dashboard', label: 'Open Today' },
      keywords: ['xp', 'level', 'unlock', 'customize', 'accessories', 'rewards', 'wardrobe', 'present', 'hat', 'shell', 'glass', 'channel', 'place', 'train', 'rooftop', 'submarine', 'orbit', 'window', 'weather', 'tape', 'secret'],
      sections: [
        {
          id: 'xp',
          title: 'How Kip earns XP',
          blocks: [
            ['p', 'Kip\'s XP comes from your real progress. Review cards, finish tasks, submit assignments, keep your study streak going, and finish focus rounds, and he grows with you. No grinding needed, just doing your work.'],
          ],
        },
        {
          id: 'levels',
          title: 'Levels and presents',
          blocks: [
            ['p', 'Up to level 30, every level brings something new. Kip throws a little party, and a present waits for you in his wardrobe. New levels also bring new titles, from **Hatchling** all the way up to **Solid Gold**.'],
            ['showcase', 'kip-unlock', 'Two rewards fill Kip\'s XP bar and he reaches level 5 with a party. In his wardrobe a present is waiting. One click opens it, and the Round glasses inside go straight on.'],
          ],
        },
        {
          id: 'customize',
          title: 'His wardrobe',
          blocks: [
            ['p', 'Click {ui:Level} at the top left of Kip\'s card to open it. He stands on the left and tries on whatever you click, and what you pick is saved straight away.'],
            ['showme', 'kip-customize', 'Show me the way into Kip\'s wardrobe'],
            ['table', ['Shelf', 'What is on it'], [
              ['New', 'Presents you have not opened yet. It is only there when there are some.'],
              ['Colours', 'The colour of his shell and of his glass.'],
              ['Wear', 'Hats, headphones, glasses and ears. One hat at a time.'],
              ['Channels', 'What the dial on his front can turn to.'],
              ['Room', 'Where he lives, what is out of the window, and the tape in his player.'],
              ['Desk', 'The things on his desk, and Kit the kit fox. Put away what you do not want out.'],
              ['Levels', 'What every level brings, and hints for the secrets.'],
            ]],
            ['p', 'Addons can bring things for him too. They are on the same shelves, and each one says which addon it is from. If you turn that addon off, Kip puts its things away until it is back.'],
            ['p', 'You can try on things he has not earned yet. They show the level they come with, and go back when you pick something else.'],
            ['p', 'He starts in the studio and can move to a night train, a rooftop, a submarine or orbit. {ui:Out of the window} works in all of them, and each place shows the same weather its own way. Clicking the window in his room changes it too.'],
            ['tip', 'His look follows him onto your desktop.'],
          ],
        },
      ],
      related: ['kip', 'pomodoro'],
    },
    {
      id: 'pomodoro',
      group: 'day',
      title: 'Pomodoro',
      kicker: 'Focus sessions',
      guide: 'Finish a focus round and I get XP too. Then go stretch!',
      icon: 'timer',
      summary: 'Work in focused rounds with short and long breaks, from the top bar, Today, Kip or Spotlight. Every round you finish earns Kip XP.',
      hero: { showcase: 'pomodoro-focus', caption: 'A focus round runs to the end (sped up here), Kip gets his XP, and the short break starts.' },
      keywords: ['focus', 'timer', 'break', 'pomo', 'round', 'alarm', 'sound', 'study session'],
      sections: [
        { id: 'start', title: 'Start a focus session', blocks: [
            ['p', 'A Pomodoro is a block of focused work followed by a short break. After a few rounds you earn a longer one. PolyKit\'s timer lives in the top bar, so it keeps counting whichever page you are on.'],
            ['steps', [
              'Click the timer in the top bar, or press {kbd:study.pomodoro}.',
              'If you like, type what you are working on in {ui:Focus goal (e.g. IT7001 Revision)}. It shows on the Today card and in the alert when the round ends.',
              'Pick a preset, or keep your own timings.',
              'Click {ui:Start Focus}. The sheet closes and the countdown begins.',
            ]],
            ['showme', 'pomodoro-start', 'Show me Start Focus'],
            ['keys', [['study.pomodoro', 'Show or hide the Pomodoro timer']]],
            ['p', 'Spotlight starts one in a single line. `+pomo 45/10 4 cycles IT6012` gives you 45 minutes of focus, 10 minute breaks, a long break after 4 rounds, and IT6012 as the goal. Press Enter to start, or {key:Mod+E} to check the details in the sheet first.'],
            ['launch', [['+pomo ', 'Start a focus session'], ['+pomo deep ', 'Go deep for 50 minutes'], ['+pomo sprint ', 'Do a quick 15 minute sprint']]],
        ] },
        { id: 'timings', title: 'Presets and your own timings', blocks: [
            ['table', ['Preset', 'Focus', 'Break', 'Long break'], [
              ['{ui:15 / 3 Sprint}', '15 min', '3 min', '10 min'],
              ['{ui:25 / 5 Classic}', '25 min', '5 min', '15 min'],
              ['{ui:50 / 10 Deep}', '50 min', '10 min', '20 min'],
            ]],
            ['p', 'For your own timings, open {ui:Customize Timer & Alerts} in the sheet. Set the focus, break and long break lengths, pick the alert sound (or {ui:Silent}), and choose whether breaks and focus rounds start by themselves.'],
            ['tip', 'Leave {ui:Auto-start Focus} off. The break then waits for you, so a coffee or a stretch never eats into your next round.'],
        ] },
        { id: 'running', title: 'While it runs', blocks: [
            ['cards', [
              ['timer', 'Top bar', 'A ring around the timer button tracks the round, and it shows the time left.'],
              ['grid', 'Today', 'The Pomodoro card shows the dial, your round and Pause, Skip and Reset.'],
              ['kip', 'Kip', 'His screen becomes the timer. Click it to open the Pomodoro sheet.'],
              ['spark', 'Desktop Kip', 'His {ui:Focus} petal pauses or resumes, with the time left.'],
            ]],
            ['try', 'mini-pomodoro', 'The Today card\'s dial, running a 10-second round. Start it, pause it, and see the break begin. It does not count towards your real rounds.'],
            ['p', 'In the sheet, {ui:Pause} holds the clock, {ui:Skip Phase} jumps to the next phase and {ui:Reset} starts again from Round 1. Skip and Reset ask first, so a stray click never costs you a round.'],
            ['note', 'Skipping a focus round moves you on to the break, but the round does not count. Let it finish to get the credit.'],
        ] },
        { id: 'anywhere', title: 'From any app', blocks: [
            ['p', 'Turn on {ui:Work from any app} for the Pomodoro shortcut in [[keyboard-shortcuts]]. From then on, {kbd:study.pomodoro} starts or pauses the timer while you work in another app, without bringing PolyKit to the front.'],
        ] },
      ],
      related: ['kip', 'kip-levels', 'today-widgets', 'spotlight'],
    },
    {
      id: 'tasks',
      group: 'day',
      title: 'Tasks and exams',
      kicker: 'Everything you have to do',
      guide: 'Press {kbd:general.newTask} on any page to add a task without leaving it.',
      icon: 'check',
      summary: 'Your own tasks, your exams and the work your courses set, in one list. Add something in a line, choose the day you will do it, and let PolyKit remind you.',
      open: { view: 'tasks', label: 'Open Tasks' },
      keywords: ['todo', 'deadline', 'exam', 'priority', 'reminder', 'remind', 'filter', 'overdue', 'plan', 'do on', 'link', 'attach', 'outlook', 'google calendar', 'undo', 'delete', 'repeat', 'recurring', 'weekly', 'checklist', 'subtasks', 'assignment', 'quiz'],
      hero: { showcase: 'task-plan', caption: 'Type a task the way you would say it and PolyKit finds the course and the time. Then pick the day you will do it, and tick things off as you go.' },
      sections: [
        { id: 'add', title: 'Add a task', blocks: [
            ['p', 'There are two ways, and both make the same task.'],
            ['cards', [
              ['spark', 'In one line', 'Type in the box at the top of Tasks, like `it6012 lab report friday 5pm`. What PolyKit understood shows under the line. Press Enter to add it.'],
              ['check', 'By hand', 'Press {ui:Add task}, or {kbd:general.newTask} on any page. Write the title, then set what you need. The title stays just as you type it.'],
            ]],
            ['showme', 'tasks-add', 'Show me the box'],
            ['p', 'If the line read something wrong, press that chip and the word goes back into the title. {ui:Keep my words} adds the whole line exactly as you typed it.'],
            ['table', ['You type', 'What it does'], [
              ['`friday`, `12 jan`, `in 3 days`, `5pm`', 'When it is due.'],
              ['`do sunday`', 'The day you will do it, apart from when it is due.'],
              ['`remind me tomorrow 9am`', 'A reminder.'],
              ['`every monday`, `every 2 weeks`', 'A task that repeats. Add `until 14 may` to end it.'],
              ['`it6012`', 'The course.'],
              ['`test`, `midterm`, `final`, `viva`', 'Marks it as an exam.'],
              ['`!high`, `urgent`', 'High priority.'],
            ]],
            ['tip', 'The same line works in Quick Tasks on Today, on a day in [[calendar|Calendar]], in Spotlight after `+task`, and in the Task petal on desktop Kip.', 'More places to type it'],
            ['launch', [['+task ', 'Make a task'], ['+exam ', 'Add an exam']]],
        ] },
        { id: 'plan', title: 'Plan when to do it', blocks: [
            ['p', 'A task can have two days: when it is **due**, and the day you will **do** it. A report due on Thursday can be on your list for Tuesday.'],
            ['p', 'Point at a task and press the calendar button, then choose a day. You can also drag a task onto a day at the top of the page. It moves to {ui:Today} when that day comes, and still says when it is due.'],
            ['p', 'The seven days across the top show how much is due and planned on each. Press one to see only that day, and press it again to go back.'],
            ['p', 'Something left over from yesterday waits in {ui:Overdue} if its due date has passed. If you only planned it, it moves to {ui:Today}.'],
        ] },
        { id: 'open', title: 'Everything about one task', blocks: [
            ['p', 'Click a task to open it beside the list. What you change is saved as you go, and the page behind it stays usable.'],
            ['list', [
              '**Reminder:** a time on the day, some days before, or any moment you pick. A task can have five.',
              '**Checklist:** one step to a line. The task shows a count such as 2 of 5, and ticking every step still leaves the task itself to you.',
              '**Link:** a note from your notebooks, a web page or a file. Pictures and PDFs open inside PolyKit.',
              '**Repeat:** needs a due date. Only the next one is in your list; finish it and the one after appears.',
              '**Exam:** see [[tasks#exams|Mark your exams]].',
            ]],
            ['p', 'Deleting a repeating task asks whether you mean {ui:Only this one} or {ui:This and later ones}.'],
        ] },
        { id: 'courses', title: 'Work from your courses', blocks: [
            ['p', 'When a course addon such as Moodle or Canvas is connected, its assignments and quizzes are in your list by themselves, marked {ui:Assignment} or {ui:Quiz}. Nothing has to be copied.'],
            ['p', 'Plan them, add notes, reminders and a checklist like any task. Their title and due date come from your course and follow it when the teacher changes them. The coloured bar in an open task takes you to the assignment itself.'],
            ['note', 'Ticking course work off only marks it as done for you in PolyKit. It never hands anything in. When you do hand it in, it is ticked off by itself.'],
        ] },
        { id: 'exams', title: 'Mark your exams', blocks: [
            ['p', 'Press {ui:Exam} in a task and choose the Study Hub decks you are revising for it.'],
            ['list', [
              'Linked decks that are studying or maintaining switch to **Exam** priority, and Study Hub paces them to the exam date. Paused decks are left alone.',
              'Kip shows it on his Nearest Exam tile and warns you when it is close.',
            ]],
        ] },
        { id: 'find', title: 'Find what matters', blocks: [
            ['p', '{ui:To Do} and {ui:Done} switch between what is left and what you finished. Search matches titles, notes and course codes; press {key:/} to jump into it. {ui:Filter} narrows the list to one course, a priority, or only your own tasks.'],
            ['launch', [['task: ', 'Search your tasks'], ['is:overdue ', 'What is past due']]],
        ] },
        { id: 'rows', title: 'Several at once, and undo', blocks: [
            ['p', '{os:Ctrl|Command}-click tasks, Shift-click for a range, or choose {ui:Select several} from the {ui:•••} button. Then plan, finish or delete them together. {ui:Select all} takes every task on screen, and only what you can see is ever selected.'],
            ['p', 'Right-click a task for everything else: do it today or tomorrow, change its priority, make a copy, or delete it.'],
            ['tip', 'Finished or deleted the wrong one? Press {ui:Undo} on the message that pops up and it comes back as it was.', 'Changed your mind?'],
            ['table', ['Key', 'On a task'], [
              ['{key:Up} {key:Down}', 'Go through the list.'],
              ['{key:Enter}', 'Open it.'],
              ['{key:Space}', 'Tick it off.'],
              ['{key:T}', 'Do it today, or take that back.'],
              ['{key:D}', 'Choose the day to do it.'],
            ]],
        ] },
        { id: 'export', title: 'Send tasks to your calendar app', blocks: [
            ['p', 'Right-click a task and choose {ui:Send to your calendar app}. It follows the **Export tasks to** choice in Settings, under Calendar:'],
            ['table', ['Target', 'What happens'], [
              ['{ui:Outlook Desktop (.ics)}', '{os:Opens it in your default calendar app.|Opens it in Microsoft Outlook, or your default calendar app when Outlook is not installed.}'],
              ['{ui:Outlook Web}', 'Opens a ready-made event in Outlook on the web.'],
              ['{ui:Google Calendar Web}', 'Opens a ready-made event in Google Calendar.'],
            ]],
            ['p', 'To send everything at once, use {ui:Send all to your calendar app} or {ui:Save all as a calendar file (.ics)} in the {ui:•••} menu.'],
        ] },
        { id: 'reminders', title: 'Reminders', blocks: [
            ['p', 'A reminder you set on a task comes at that moment. Without one, PolyKit reminds you a day before a task is due, and again about an hour before. Turn {ui:Tasks & Exam Dates} on or off, or change how early the first one comes, in Settings under Notifications.'],
            ['open', 'tasks', 'Open Tasks'],
        ] },
      ],
      related: ['calendar', 'spotlight', 'study-hub'],
    },
    {
      id: 'calendar',
      group: 'day',
      title: 'Calendar',
      kicker: 'Your month in one place',
      guide: 'Add your Google or Outlook calendar once, and it keeps itself up to date.',
      icon: 'calendar',
      summary: 'Your classes, tasks, course deadlines and other calendars together. Drag a task to another day, and bring in Google, Outlook or Apple calendars.',
      open: { view: 'calendar', label: 'Open Calendar' },
      keywords: ['ics', 'outlook', 'google', 'apple', 'subscribe', 'feed', 'import', 'webcal', 'events', 'month', 'week', 'agenda', 'layers', 'drag'],
      sections: [
        { id: 'layers', title: 'Everything in one calendar', blocks: [
            ['p', 'Press {ui:Calendars} to choose what shows. Calendar remembers it for next time.'],
            ['showme', 'calendar-layers', 'Show me Calendars'],
            ['cards', [
              ['check', 'Tasks', 'Your tasks, exams and course work: a full circle on the day it is due, a dashed one on the day you will do it.'],
              ['cap', 'Classes', 'Your timetable, with times and rooms.'],
              ['book', 'Your courses', 'Other dates from a connected course addon.'],
              ['link', 'Other calendars', 'The ones you add from Google, Outlook, Apple or a file.'],
            ]],
            ['p', 'What you finished or handed in is crossed out, so you can see what is left at a glance.'],
        ] },
        { id: 'views', title: 'Month, week and agenda', blocks: [
            ['table', ['View', 'Best for', 'Key'], [
              ['{ui:Month}', 'The big picture. Weeks start on the day you pick in Settings.', '{key:M}'],
              ['{ui:Week}', 'Your classes hour by hour, with tasks around them.', '{key:W}'],
              ['{ui:Agenda}', 'A plain list of the next 30 days.', '{key:A}'],
            ]],
            ['p', 'Use the arrows, or {key:Left} and {key:Right}, to move, and {ui:Today} or {key:T} to come back.'],
        ] },
        { id: 'day', title: 'Plan a day', blocks: [
            ['steps', [
              'Click a day. Everything on it is listed beside the calendar.',
              'Type into {ui:Quick add for this day} and press Enter. A time in the line works too, like `gym 6pm`.',
              'Tick a task to finish it, or click it to open it.',
            ]],
            ['p', 'Drag a task to another day to move it. For course work, that moves the day you will do it; the due date stays the one your teacher set.'],
            ['p', '{ui:Add task} opens the full form with the chosen day filled in.'],
        ] },
        { id: 'feeds', title: 'Add other calendars', blocks: [
            ['p', 'Add the calendars you already use, like your own Google Calendar, a club schedule or your Outlook account, and they keep themselves up to date.'],
            ['steps', [
              'Copy the calendar\'s iCal link from Google, Outlook or Apple Calendar.',
              'In Calendar, press {ui:Calendars}, then {ui:Add a calendar link…}.',
              'Paste the link, give it a name and a colour, and press {ui:Add Calendar}.',
            ]],
            ['p', '**Your university\'s platform can be added too,** even one PolyKit has no addon for. Blackboard, Brightspace, Google Classroom and most others can give you a calendar link with your due dates. Look for "Subscribe", "Export" or "Get external calendar link" on the platform\'s calendar page.'],
            ['p', 'They update by themselves, and {ui:Refresh now} in the same panel does it right away. Change how often in Settings under Calendar.'],
            ['note', 'An iCal link often works like a password for that calendar. PolyKit keeps it on your computer. Removing a calendar here only takes it out of PolyKit, not out of Google or Outlook.'],
        ] },
        { id: 'files', title: 'Calendar files', blocks: [
            ['p', 'Got an exam schedule or an event as a `.ics` file? Press {ui:Calendars}, then {ui:Import a calendar file (.ics)…} and choose one or more files. Each gets its own line in the panel, where you can hide it or remove it.'],
            ['p', 'To send your tasks the other way, into Outlook or Google Calendar, see [[tasks#export|Send tasks to your calendar app]].'],
            ['open', 'calendar', 'Open Calendar'],
        ] },
      ],
      related: ['tasks', 'today-widgets'],
    },
  ]);
})(typeof window !== 'undefined' ? window : globalThis);

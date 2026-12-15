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
      keywords: ['dashboard', 'bento', 'home', 'customize', 'layout', 'arrange', 'resize', 'shelf', 'reset'],
      sections: [
        { id: 'glance', title: 'Your day at a glance', blocks: [
            ['p', 'Today is the first thing you see when PolyKit opens. It is a board of cards, and each card answers a question you would otherwise go and look up: what is next, what is due, and what to study.'],
            ['cards', [
              ['arrowRight', 'Up Next', 'Your next class or the next thing due, with a countdown that ticks every second.'],
              ['calendar', 'Timetable', 'Your week of classes from Settings, with today\'s column picked out.'],
              ['check', 'Quick Tasks', 'Add a task in one line and tick off what is done.'],
            ]],
            ['p', 'Out of the box you also get your pinned assignments, a row of numbers (classes, what is due in 48 hours and this week), what is new in Moodle, Kip, upcoming deadlines and announcements. Every one of them can move, grow, shrink or go.'],
            ['keys', [['view.dashboard', 'Open Today']]],
        ] },
        { id: 'customize', title: 'Rearrange it', blocks: [
            ['steps', [
              'On Today, click {ui:Customize} at the top. Every card shows its name, and the widget shelf opens along the bottom.',
              'Drag a card to move it. An outline shows where it will land, and the other cards only shift once you let go.',
              'Drag the handle in a card\'s corner to make it bigger or smaller.',
              'Click {ui:Done} when it looks right. Leaving Today finishes too.',
            ]],
            ['showme', 'today-customize', 'Show me Customize on Today'],
            ['try', 'bento-play', 'A small board in customize mode. Move a card, pull its corner to resize it, or bring one in from the shelf. Your real Today board stays as it is.'],
            ['p', 'Every card has {ui:Remove}, and you can always add it back from the shelf. Cards with options also show {ui:Settings}, and some can {ui:Share} themselves with a classmate.'],
            ['showcase', 'bento-resize', 'Drag the corner handle and the outline snaps a row at a time. Let go, and the card grows while the cards below it step down to make room.'],
            ['tip', 'Changed your mind halfway through a move? Press {key:Escape} and the card glides back to where it was.', 'Take back a move'],
        ] },
        { id: 'add', title: 'Add cards from the shelf', blocks: [
            ['p', 'While you customize, the shelf at the bottom holds every card you can add, sorted into tabs: {ui:Overview}, {ui:Schedule}, {ui:Coursework}, {ui:Study & focus}, {ui:Tools} and {ui:Made by AI}.'],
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
        { id: 'reset', title: 'Start over', blocks: [
            ['p', 'Cards float up to fill any gap, and your layout saves itself as you go, so there is nothing to tidy or save.'],
            ['p', 'Want a clean slate? Click {ui:Reset layout} on the shelf and confirm. Every card goes back to its first place, and cards you added are taken off the page.'],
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
      summary: 'Every card you can place on Today, from your timetable and tasks to Moodle messages, sticky notes and the Pomodoro dial, and how to get the most from each.',
      open: { view: 'dashboard', label: 'Open Today' },
      keywords: ['widget', 'tile', 'schedule', 'stat cards', 'timetable', 'friend', 'compare', 'sticky note', 'web page', 'chat'],
      sections: [
        { id: 'overview', title: 'Overview and schedule', blocks: [
            ['p', 'Click {ui:Customize} on Today to open the widget shelf. Here is what each card does, tab by tab.'],
            ['table', ['Card', 'What it gives you'], [
              ['Up Next', 'Your next class and your next deadline, with a live countdown. Buttons open the assignment brief, or copy an AI prompt for it. With nothing coming up it says **All Caught Up**.'],
              ['Stat Cards', 'Three quick numbers: your classes, what is due within 48 hours and what is due this week. It waits on the shelf until you add it. Addons can add numbers of their own.'],
              ['Kip', 'Your desk buddy, who reacts to your day. See [[kip]].'],
              ['University Timetable', 'Your week of classes, without the weekend days you picked in Settings unless you have a class then. Today\'s column stands out.'],
              ['Month calendar', 'A month of tasks, classes, deadlines and calendar feeds. Click a day to open it in [[calendar|Calendar]].'],
            ]],
        ] },
        { id: 'coursework', title: 'Coursework', blocks: [
            ['table', ['Card', 'What it gives you'], [
              ['Upcoming Deadlines & Quizzes', 'What is due next, assignments and quizzes. Click the star on an assignment to pin it.'],
              ['Pinned Assignments', 'The assignments you pinned, in one strip. It hides itself when nothing is pinned.'],
              ['Moodle Updates', 'New slides, grades and activity from the last 7 days, or since you last pressed {ui:Mark Seen}.'],
              ['Recent Announcements', 'The newest posts from your courses.'],
              ['Course links', 'The courses you choose, each with {ui:Open} and {ui:Vault folder} for its offline files.'],
              ['Starred', 'Your starred courses and pinned assignments in one place.'],
              ['Quick chat', 'Your Moodle messages with unread counts. Open a conversation to read it and reply without leaving Today.'],
            ]],
            ['tip', 'Add {ui:Course links} more than once: one card for this week\'s hardest courses, another for the rest.'],
        ] },
        { id: 'focus-tools', title: 'Study, focus and tools', blocks: [
            ['table', ['Card', 'What it gives you'], [
              ['Study Hub', 'Cards due today and your decks. The button reviews everything due, or lets you practise when nothing is. Click a deck to study just that one.'],
              ['Pomodoro', 'A focus dial with round markers, 15, 25 and 50 minute presets, and how many sessions you finished today. See [[pomodoro]].'],
              ['Quick Tasks', 'Type in {ui:Add a quick task...} and press Enter. Your next tasks sit below, ready to tick off. {ui:Details} opens the full task form with what you typed.'],
              ['Sticky note', 'A note that saves as you type. Add as many as you like.'],
              ['Web page', 'Any https page you trust, such as a playlist or a shared timetable, right on Today. Paste a normal link: YouTube, Vimeo, Spotify and Google Docs links turn into players by themselves. Turn on {ui:Seamless mode} for a page that fills the card edge to edge.'],
            ]],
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
      summary: 'Kip is the little CRT monitor who lives on your Today board. He keeps an eye on your classes and deadlines, keeps you company through focus sessions, and can hop out of his card to live on your desktop.',
      open: { view: 'dashboard', label: 'Say hi on Today' },
      hero: { showcase: 'kip-dragout', caption: 'Pull Kip out of his card and he lands on your desktop. Throw him, pet him, and click him for quick actions.' },
      keywords: ['companion', 'pet', 'crt', 'desktop', 'petals', 'drag', 'dock', 'tuck', 'mascot'],
      sections: [
        {
          id: 'meet',
          title: 'Meet Kip',
          blocks: [
            ['p', 'Kip sits at a little desk in his card on Today. He reads the same things PolyKit already knows about your week, and his face and speech bubble change to match. Nothing he says comes from the internet: it is all worked out on your computer.'],
            ['cards', [
              ['calendar', 'Classes', 'He warns you when a class is close, and knows when you are in one.'],
              ['check', 'Deadlines', 'Exams under 24 hours away and a crunch of due work move to the front of his mind.'],
              ['cards', 'Study queue', 'When Study Hub cards are due, he asks to be fed a review session.'],
              ['timer', 'Focus', 'During a Pomodoro his screen turns into the timer and he keeps quiet.'],
            ]],
            ['p', 'Click his speech bubble to hear another line. He always leads with what needs you most, and while a Pomodoro runs his screen turns into the timer.'],
            ['note', 'The tiles under his desk show your next class, your nearest exam and your Study Hub queue, with a {ui:Start Review} button to jump straight in.'],
          ],
        },
        {
          id: 'desk',
          title: 'Play with his desk',
          blocks: [
            ['p', 'Almost everything on his desk does something when you click it. Turn the dial to change the vibe, flick the lamp, switch on the lo-fi speaker, or change the weather out of his window. Then go and find the rest yourself. (Maybe do not poke him too many times in a row. He gets dizzy.)'],
            ['tip', 'While a Pomodoro is running, clicking his screen opens the Pomodoro sheet, so you can pause or skip without leaving Today.', 'Shortcut on his screen'],
          ],
        },
        {
          id: 'desktop',
          title: 'Take him out onto your desktop',
          blocks: [
            ['p', 'Kip can leave his card and live on your desktop, on top of your other windows, and your clicks pass straight through everywhere except Kip himself.'],
            ['steps', [
              'Press on Kip in his card and drag. He pops out under your pointer.',
              'Carry him anywhere and let go. He drops to the bottom of your screen and lands on his feet.',
              'His card on Today now says {ui:Kip is out on your desktop}, with {ui:Dock Kip back} and {ui:Size and options}.',
            ]],
            ['p', 'You can also press {kbd:kip.toggle}, use {ui:Pop out Kip} in the {os:tray menu|menu bar}, or open the card menu on Today.'],
            ['tip', 'He remembers where you left him, his size, and whether he was tucked away. If he was out when you quit, he comes back out the next time PolyKit starts.'],
          ],
        },
        {
          id: 'throw',
          title: 'Throw him, pet him, tuck him away',
          blocks: [
            ['cards', [
              ['spark', 'Throw', 'Drag him and let go with some speed. He flies, bounces off the floor and the screen edges, and lands. Throw him hard and he sees stars for a moment.'],
              ['kip', 'Cling', 'Let go slowly right next to the left or right side of the screen and he holds on to the edge.'],
              ['gift', 'Pet', 'Rub your pointer back and forth over him, without clicking. Hearts float up.'],
              ['arrowRight', 'Tuck', 'Double-click him to tuck him half off the side of the screen. Point at him to peek him back out.'],
            ]],
            ['p', 'Left alone he wanders: every so often he walks along the bottom of your screen, waves or hops. His eyes follow your pointer when it is near, and after a while with nothing to do he gets curious, then sleepy.'],
            ['p', 'Right-click him for the size ring: {ui:Small}, {ui:Normal} or {ui:Large}, plus {ui:Dock}.'],
          ],
        },
        {
          id: 'petals',
          title: 'Quick actions on his petals',
          blocks: [
            ['p', 'Click Kip once, or press {kbd:kip.menu} from anywhere, and a ring of round buttons blooms around him. Pick one with the pointer, or press its number.'],
            ['table', ['Petal', 'What it does'], [
              ['Task', 'Opens a one-line field. Type the task and press Enter, and Kip tells you it is saved to your tasks.'],
              ['Note', 'The same quick field, for a note to your journal.'],
              ['Focus', 'Opens the focus panel. While a session runs it becomes Pause or Resume, with the time left.'],
              ['Timer', 'A quick countdown, for tea or a power nap.'],
              ['Colour', 'Picks a colour from anywhere on your screen and copies it.'],
              ['Search', 'Opens Spotlight, so you can jump anywhere in PolyKit.'],
              ['Study', 'Opens the Study Hub. It shows how many cards are due.'],
              ['Tuck away', 'Tucks him to the side of the screen. It reads Come out when he is tucked.'],
            ]],
            ['tip', 'In the ring, the arrow keys move between petals and Esc closes it.'],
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
              'Click {ui:Dock Kip back} on his card.',
              'Use the {ui:Dock} petal in his size ring (right-click him).',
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
      kicker: 'XP, unlocks and customizing',
      icon: 'trophy',
      summary: 'Everything you do in PolyKit earns Kip XP. As he levels up he unlocks new screen colours, accessories, desk items, scenes and arcade games.',
      open: { view: 'dashboard', label: 'Open Today' },
      keywords: ['xp', 'level', 'unlock', 'customize', 'phosphor', 'accessories', 'rewards', 'wardrobe'],
      sections: [
        {
          id: 'xp',
          title: 'How Kip earns XP',
          blocks: [
            ['p', 'Kip\'s XP comes from your real progress. Review cards, finish tasks, submit assignments, keep your study streak going, finish focus rounds and play the Break Arcade, and he grows with you. No grinding needed, just doing your work.'],
          ],
        },
        {
          id: 'levels',
          title: 'Levels and titles',
          blocks: [
            ['p', 'Every level comes with a new title, from **Hatchling** all the way up to **Campus Icon**. When he levels up, his card throws a little party and you get a toast with his new title.'],
            ['showcase', 'kip-unlock', 'Two rewards fill Kip\'s XP bar and he reaches level 5 with a party and a toast. In {ui:Customize}, the Round Study Glasses have just unlocked on the Wardrobe tab, and one click puts them on.'],
          ],
        },
        {
          id: 'customize',
          title: 'Customize his look',
          blocks: [
            ['steps', [
              'On Today, open the {ui:Customize} button on Kip\'s card.',
              '**Wardrobe**: pick his screen colour (Amber, Mint, Coral, Ice or Paper) and his accessories.',
              '**Studio & Arcade**: choose the window backdrop and the Break Arcade cabinet frame.',
              '**Rewards**: see what unlocks next and the full level roadmap.',
            ]],
            ['showme', 'kip-customize', 'Show me the Customize button on Kip\'s card'],
            ['p', 'Locked items show the level they open at, so you know what you are working towards: new screen colours, glasses, headphones, plants, desk goodies and two more arcade games. {ui:Reset} puts his original look back.'],
            ['tip', 'His look follows him onto your desktop: desktop Kip is drawn from the same parts as his card.'],
          ],
        },
      ],
      related: ['kip', 'pomodoro'],
    },
    {
      id: 'pomodoro',
      group: 'day',
      title: 'Pomodoro and the Break Arcade',
      kicker: 'Focus sessions',
      guide: 'Finish a focus round and I\'ll pick a break game for you. It earns me XP too!',
      icon: 'timer',
      summary: 'Work in focused rounds with short and long breaks, from the top bar, Today, Kip or Spotlight. Every round you finish unlocks a quick arcade game that earns Kip XP.',
      hero: { showcase: 'pomodoro-focus', caption: 'A focus round runs to the end (sped up here), the break starts, and a Break Arcade game unlocks to play while you rest.' },
      keywords: ['focus', 'timer', 'break', 'arcade', 'games', 'pomo', 'round', 'alarm', 'sound', 'study session'],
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
            ['tip', 'Leave {ui:Auto-start Focus} off. The break then waits for you, so a long game or a coffee never eats into your next round.'],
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
            ['note', 'Skipping a focus round moves you on to the break, but the round does not count and no game unlocks. Let it finish to get the credit.'],
        ] },
        { id: 'arcade', title: 'Play the Break Arcade', blocks: [
            ['p', 'Every focus round you finish unlocks a break game. Kip picks one at random from the games you have unlocked.'],
            ['steps', [
              'When the round ends, click {ui:Play Break Game}. It is on the Pomodoro sheet, the Pomodoro card, Kip\'s card and next to the timer in the top bar.',
              'Choose a difficulty: {ui:Easy}, {ui:Normal} or {ui:Hard}.',
              'Play, then get back to work when the break ends. If it ends mid-game, the arcade lets you know.',
            ]],
            ['cards', [
              ['cards', 'Coffee Drop', 'Drop and merge coffee, from a single bean up to the Golden Grad Cap.'],
              ['shapes', 'Espresso Cup Shuffle', 'Follow the Golden Bean as the cups shuffle, from 3 cups up to 5.'],
              ['puzzle', 'Late to Lecture', 'An endless runner: hop textbooks and warning signs, duck paper planes.'],
              ['play', 'Lo-Fi Beat Tapper', 'Tap and hold falling notes in time with lo-fi chimes. Opens at Kip level 4.'],
              ['bridge', 'Untangle Kip\'s Signal', 'Rotate tiles to power Kip back on before the clock runs out. Opens at level 7.'],
            ]],
            ['note', 'The game belongs to that break. Starting the next focus round, skipping or resetting puts it away, and so does the break ending.'],
        ] },
        { id: 'xp', title: 'Scores, XP and full screen', blocks: [
            ['p', 'The better you score, the more XP Kip gets, and a new best adds a bonus. Best scores are kept for each difficulty. Lo-Fi Beat Tapper also has a {ui:Hardcore} difficulty with one life, and lets you choose {ui:Timed (45s)} or {ui:3-Strike Endless}. See [[kip-levels]] for what XP unlocks.'],
            ['p', 'The arcade opens full screen. To play in a window instead, turn off {ui:Launch Break Arcade in Full Screen} in Settings. To practice unlocked games anytime (0 XP), open Spotlight ({kbd:nav.spotlight}) and type `arcade`.'],
            ['tip', 'Spotlight listens for more than commands. They say a word from a very old game opens a door somewhere in here. You did not hear it from us.', 'Psst'],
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
      summary: 'Keep your own tasks next to your Moodle deadlines, mark exams so Study Hub paces your decks for them, find anything with a few filters, and send it all to your calendar.',
      open: { view: 'tasks', label: 'Open Tasks' },
      keywords: ['todo', 'deadline', 'exam', 'priority', 'reminder', 'filter', 'overdue', 'outlook', 'google calendar', 'undo', 'delete'],
      sections: [
        { id: 'add', title: 'Add a task', blocks: [
            ['steps', [
              'Click {ui:+ Add Task} on the Tasks page, or press {kbd:general.newTask} from anywhere in PolyKit.',
              'Give it a title. The rest is up to you: {ui:Due Date}, {ui:Due Time}, {ui:Course Code} (like IT6011), {ui:Priority} and {ui:Notes (optional)}.',
              'Click {ui:Add Task}. It lands at the top of your list.',
            ]],
            ['showme', 'tasks-add', 'Show me + Add Task'],
            ['keys', [['general.newTask', 'New task'], ['view.tasks', 'Open Tasks']]],
            ['p', 'Even faster, type it into Spotlight the way you would say it: `+task IT6012 report Friday 2pm !high`. PolyKit works out the course, the date, the time and the priority.'],
            ['launch', [['+task ', 'Make a task'], ['+exam ', 'Add an exam']]],
            ['tip', 'Tasks also come in from the Quick Tasks card on Today, the Task petal on desktop Kip, the day box in [[calendar|Calendar]], and {ui:+ Add to Tasks} on any Moodle assignment or quiz.', 'More ways in'],
        ] },
        { id: 'exams', title: 'Mark your exams', blocks: [
            ['p', 'Tick {ui:Exam (auto-pace linked Study Hub decks)} and a {ui:Linked Study Decks} picker appears. Choose the decks you are revising for that exam. This one tick does a lot:'],
            ['list', [
              'The task gets an **EXAM** badge, and each linked deck shows as a **Deck:** chip that opens it.',
              'Linked decks that are studying or maintaining switch to **Exam** priority, and Study Hub paces them to the exam date. Paused decks are left alone.',
              'Kip shows it on his Nearest Exam tile and warns you when it is close.',
            ]],
            ['tip', 'In Spotlight, words like midterm, final, viva or lab exam make a `+task` an exam by themselves.'],
        ] },
        { id: 'find', title: 'Find what matters', blocks: [
            ['p', 'The tabs at the top switch between {ui:Active}, {ui:Completed} and {ui:All}. The search box matches titles, notes and course codes. Press {key:/} to jump into it without the mouse.'],
            ['p', 'Filter by due date (like {ui:Overdue} or {ui:Due Today}), by priority, or by where a task came from, such as Moodle or one course. {ui:Clear} turns every filter off.'],
            ['showcase', 'task-filter', 'Tick a task and it leaves {ui:Active}. Then {ui:Due Today} narrows the list, and the counter shows how many tasks are shown and how many are still active.'],
            ['launch', [['task: ', 'Search your tasks'], ['is:overdue ', 'What is past due']]],
        ] },
        { id: 'rows', title: 'Work with a task', blocks: [
            ['p', 'Tick the checkbox to finish a task. {ui:Edit} changes it in place, {ui:.ics ↗} sends it to your calendar, {ui:Brief} opens a Moodle assignment, and {ui:✕} deletes it. PolyKit always asks first.'],
            ['p', 'To handle several at once, {os:Ctrl|Command}-click tasks, Shift-click for a range, or press {ui:Select} and click each one. {ui:Select All} takes every task on screen. Then choose {ui:Complete} or {ui:Delete}; ✕ or Escape stops selecting. Only tasks you can see are ever selected, so to clear finished ones, open {ui:Completed}, then {ui:Select}, {ui:Select All} and {ui:Delete}.'],
            ['tip', 'Deleted or completed the wrong ones? Press {ui:Undo} on the message that pops up, and they come back as they were.', 'Changed your mind?'],
        ] },
        { id: 'export', title: 'Send tasks to your calendar', blocks: [
            ['p', '{ui:.ics ↗} on a task follows the {ui:Task Export Target} you chose in Settings, under Calendar:'],
            ['table', ['Target', 'What happens'], [
              ['{ui:Outlook Desktop (.ics)}', '{os:Opens it in your default calendar app.|Opens it in Microsoft Outlook, or your default calendar app when Outlook is not installed.}'],
              ['{ui:Outlook Web (O365)}', 'Opens a ready-made event in Outlook on the web.'],
              ['{ui:Google Calendar Web}', 'Opens a ready-made event in Google Calendar.'],
            ]],
            ['p', 'To send everything at once, use {ui:Export to Outlook} or {ui:Download .ics} at the top of the page. Both include your active tasks and pinned Moodle assignments.'],
        ] },
        { id: 'reminders', title: 'Reminders', blocks: [
            ['p', 'With desktop alerts on, PolyKit reminds you a day before a task is due, and again about an hour before. Turn {ui:Tasks & Exam Dates} on or off, or change how early the first reminder comes, in Settings under Notifications.'],
            ['open', 'tasks', 'Open Tasks'],
        ] },
      ],
      related: ['calendar', 'spotlight', 'study-hub', 'assignments'],
    },
    {
      id: 'calendar',
      group: 'day',
      title: 'Calendar',
      kicker: 'Your month in one place',
      guide: 'Add your Google or Outlook calendar as a feed, and it keeps itself up to date.',
      icon: 'calendar',
      summary: 'See your classes, Moodle deadlines, tasks and other calendars together, plan any day in a couple of clicks, and subscribe to Google, Outlook or Apple calendars.',
      open: { view: 'calendar', label: 'Open Calendar' },
      keywords: ['ics', 'outlook', 'google', 'apple', 'subscribe', 'feed', 'import', 'webcal', 'events', 'month', 'week', 'agenda', 'layers'],
      sections: [
        { id: 'layers', title: 'Everything in one calendar', blocks: [
            ['p', 'Calendar puts four kinds of things on the same grid, so you can spot a busy week early. The {ui:Layers:} chips above it turn each kind on or off.'],
            ['showme', 'calendar-layers', 'Show me the layer chips'],
            ['cards', [
              ['check', 'Tasks', 'Your own tasks and exams, on their due dates.'],
              ['cap', 'University Schedule', 'Your classes from your timetable, with times and rooms.'],
              ['book', 'Moodle Deadlines', 'Assignments and quizzes from your courses.'],
              ['link', 'ICS Subscriptions', 'Calendars you add from Google, Outlook, Apple or a file.'],
            ]],
            ['p', 'Finished tasks and submitted assignments are crossed out, so you can see what is left at a glance. Calendar remembers your layers and your view for next time.'],
            ['keys', [['view.calendar', 'Open Calendar']]],
        ] },
        { id: 'views', title: 'Month, week and agenda', blocks: [
            ['table', ['View', 'Best for', 'Key'], [
              ['{ui:Month}', 'The big picture. Weeks start on the day you pick in Settings.', '{key:M}'],
              ['{ui:Week}', 'Planning the next seven days. Empty days say **Free**.', '{key:W}'],
              ['{ui:Agenda}', 'A plain list of the next 30 days.', '{key:A}'],
            ]],
            ['p', 'The arrows step a month, a week or two weeks at a time, depending on the view, and {ui:Today} brings you back. With the keyboard, use {key:Left} and {key:Right} to step and {key:T} for today.'],
        ] },
        { id: 'day', title: 'Plan a day', blocks: [
            ['steps', [
              'Click a day. The panel beside the calendar lists everything on it.',
              'Type into {ui:Quick add task for this day...} and press Enter to add a task due that day.',
              'Tick a task to finish it, use {ui:Edit} to change it, or {ui:Open} to jump to a Moodle assignment.',
            ]],
            ['p', 'Need more than a title? {ui:+ New Task} opens the full task form with the day you picked already filled in.'],
            ['tip', 'The day box takes the title as it is. To set a time or a priority in the same line, use `+task` in Spotlight instead.'],
        ] },
        { id: 'feeds', title: 'Subscribe to other calendars', blocks: [
            ['p', 'Add the calendars you already live in, like your personal Google Calendar, a club schedule or your Outlook account, and they keep themselves up to date.'],
            ['steps', [
              'Copy the calendar\'s iCal address from Google, Outlook or Apple Calendar.',
              'In Calendar, click {ui:+ Add ICS Feed}.',
              'Fill in {ui:Calendar Name}, paste the address into {ui:ICS Feed URL (Google / Outlook / Apple / webcal://)}, and pick a colour.',
              'Click {ui:Save Subscription}.',
            ]],
            ['p', 'Feeds update by themselves, and {ui:Refresh} fetches them right now. Change how often they update in Settings under Calendar.'],
            ['note', 'An iCal address often works like a password for that calendar. PolyKit keeps it on your computer. Removing a feed here only takes it out of PolyKit, not out of Google or Outlook.'],
        ] },
        { id: 'files', title: 'Import files and manage your calendars', blocks: [
            ['p', 'Got an exam schedule or an event as a `.ics` file? Click {ui:Import .ics} and choose one or more files.'],
            ['p', 'Every feed and file gets its own chip under the layers. Click the chip to hide or show that calendar, or its {ui:✕} to remove it. PolyKit asks first.'],
            ['p', 'Your next events from feeds and files also show on the Tasks page, in the {ui:Upcoming Calendar} card.'],
            ['open', 'calendar', 'Open Calendar'],
        ] },
        { id: 'out', title: 'Send your tasks out', blocks: [
            ['p', 'Calendar reads other calendars in. To send your PolyKit tasks the other way, into Outlook or Google Calendar, use {ui:.ics ↗} on a task or the export buttons on the Tasks page. See [[tasks|Send tasks to your calendar]].'],
        ] },
      ],
      related: ['tasks', 'today-widgets'],
    },
  ]);
})(typeof window !== 'undefined' ? window : globalThis);

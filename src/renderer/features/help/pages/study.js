// Docs pages: Study. Format: src/shared/helpDocs.js.
(function attachHelpPagesStudy(pkRoot) {
  'use strict';
  const Docs = pkRoot.PolyKitHelpDocs || require('../../../../shared/helpDocs.js');

  Docs.addPages([
  {
    id: 'study-hub',
    group: 'study',
    title: 'Study Hub',
    kicker: 'Your study home',
    icon: 'book',
    summary: 'Notebooks, decks and your review queue live together in the Study Hub. Its Overview shows what is due today, your streak, the exams ahead and how well each course is sticking, with a button on every card to start studying.',
    open: { view: 'study', section: 'overview', label: 'Open Study Hub' },
    keywords: ['overview', 'study', 'streak', 'radar', 'mastery', 'dashboard', 'goal', 'badge'],
    sections: [
      { id: 'home', title: 'One place to study', blocks: [
        ['p', 'Press {kbd:view.study} or choose **Study Hub** in the sidebar. Three tabs sit at the top: {ui:Overview}, {ui:Notebooks} and {ui:Decks}. PolyKit remembers the one you used last, and a first visit opens {ui:Overview}.'],
        ['cards', [
          ['repeat', 'Today\'s review', 'A ring that fills as you work through today\'s cards, with your streak beside it.'],
          ['calendar', 'Exam and quiz radar', 'Your exams, quizzes and assignments ahead, each with the deck that helps you prepare.'],
          ['pen', 'Today\'s journal', 'Add a line without leaving the Overview, and pick up the pages you wrote last.'],
          ['chart', 'Course and deck mastery', 'How much of each course you have truly learned, one ring per course.'],
        ]],
        ['p', 'The ribbon on Overview has the quick starts: {ui:New Page}, {ui:Today\'s Journal} and {ui:New Deck} under **Create**, and {ui:Start Daily Review}, {ui:Exam Mode} and {ui:Pull Quizzes} under **Study**.'],
      ] },
      { id: 'today', title: 'Today\'s review and your streak', blocks: [
        ['p', 'The ring shows how many cards you have reviewed against today\'s goal. The goal is what you already reviewed plus what is still waiting within your daily limits, so it never asks for more than your settings allow.'],
        ['table', ['Count', 'What it means'], [
          ['**New**', 'Cards you have never studied, up to today\'s new-card limit.'],
          ['**Learning**', 'Cards you met recently that come back within the day.'],
          ['**Due**', 'Cards whose next review date has arrived.'],
        ]],
        ['steps', [
          'Click {ui:Start Daily Review}. The button shows how many cards are left, like **Start Daily Review (24 cards)**.',
          'Work through the queue. The ring and the counts update as you go.',
          'When nothing is left the button reads {ui:Browse decks}, and the hint says **All caught up for today.**',
        ]],
        ['p', 'Next to the ring, the streak counts the days in a row on which you reviewed at least one card, and seven bars show how many cards you reviewed on each of the last seven days.'],
        ['facts', [['Badges at', '3, 7, 14, 30, 60, 100, 365 days'], ['Streak counts', 'Back from today'], ['Activity bars', 'Last 7 days']]],
        ['note', 'The streak counts back from today, so it reads **0d** until you review your first card of the day. One card is enough to bring it back.', 'Keep it alive'],
      ] },
      { id: 'radar', title: 'The exam and quiz radar', blocks: [
        ['p', 'The radar lists what is coming up, soonest first, under **Today**, **This week** and **Later**. Anything two days away or less is highlighted.'],
        ['list', [
          'Your own tasks marked as exams, up to 120 days ahead.',
          'Moodle quizzes and assignments already saved on this computer, up to 30 days ahead.',
        ]],
        ['table', ['Button', 'What it does'], [
          ['{ui:Study}', 'Drills the deck for that item: the deck linked to the exam first, then the busiest deck for the same course, then a deck with the same name.'],
          ['{ui:Make a deck}', 'Opens the new deck sheet with the title and course already filled in. Nothing is saved until you click {ui:Save Deck}.'],
          ['{ui:Notes}', 'Opens the notebook for that course.'],
        ]],
        ['p', 'The radar shows six items at first and up to twelve in total. **Show all** reveals the rest.'],
        ['note', 'The radar only reads what is already saved, so it never contacts Moodle by itself. When it is empty you get {ui:+ Add Exam Task} and {ui:Sync Moodle} ({ui:Open Moodle} if you are signed out).', 'Nothing fetched in the background'],
        ['launch', [['+exam ', 'Add an exam'], ['quiz: ', 'Find a Moodle quiz']]],
      ] },
      { id: 'mastery', title: 'Course and deck mastery', blocks: [
        ['p', 'Each course gets a ring showing the share of its cards you have mastered. A card counts as mastered once it has graduated to review and its next interval is 14 days or more, so the ring only grows when knowledge really sticks.'],
        ['list', [
          'Under the ring you see how many cards are due and new for that course. Paused decks are left out of those counts.',
          'Up to three decks are listed, each with its own percentage. When a course has more, a button shows the rest.',
          '{ui:Study} beside a course studies all of its decks at once. Click a deck row to study just that deck.',
          '{ui:All decks} jumps to the {ui:Decks} tab.',
        ]],
        ['tip', 'The {ui:Study} buttons on Overview open every card in the deck, not just the due ones. For the scheduled queue, use {ui:Start Daily Review}.', 'Cram or review'],
      ] },
      { id: 'journal', title: 'Journal and recent pages', blocks: [
        ['p', 'Type into **Today\'s journal** and press Enter, or click {ui:Add}. The last few lines show underneath, and clicking them opens the full journal. From any screen, {kbd:notebook.quickCapture} adds a line too.'],
        ['p', '**Continue writing** lists your six most recently edited pages, with their notebook and how long ago you changed them. {ui:All notes} opens the {ui:Notebooks} tab. More in [[journal-links]].'],
      ] },
      { id: 'keys', title: 'Shortcuts', blocks: [
        ['keys', [
          ['view.study', 'Open the Study Hub'],
          ['study.dailyReview', 'Start today\'s review from anywhere'],
          ['notebook.quickCapture', 'Add a line to today\'s journal'],
          ['study.pomodoro', 'Show or hide the focus timer'],
        ]],
        ['p', 'On the tab strip, the Left and Right arrow keys, Home and End move between {ui:Overview}, {ui:Notebooks} and {ui:Decks}.'],
      ] },
    ],
    related: ['daily-review', 'decks', 'notebooks', 'practice-exam'],
  },
  {
    id: 'daily-review',
    group: 'study',
    title: 'Daily Review',
    kicker: 'Spaced repetition',
    guide: 'A few minutes every day beats one long cram. Start with the cards due today.',
    icon: 'repeat',
    summary: 'Review the cards that are due today across every deck. PolyKit schedules each card with FSRS so you see it again right before you would forget it, and paces decks linked to an exam so you finish them in time.',
    open: { view: 'study', label: 'Open Study Hub' },
    hero: { showcase: 'review-rate', caption: 'Show a card\'s answer, rate how well you knew it, and the next card slides in. Each rating sets when the card comes back.' },
    keywords: ['fsrs', 'spaced repetition', 'flashcards', 'due', 'streak', 'retention', 'interval', 'exam pacing', 'priority', 'new cards'],
    sections: [
      { id: 'why', title: 'Why spaced repetition works', blocks: [
        ['p', 'Cramming fades fast. Spaced repetition shows you each card just as you are about to forget it, which is when a review strengthens memory the most. PolyKit uses **FSRS**, a modern scheduler that adjusts to every rating you give, so easy cards drift weeks or months apart while hard ones keep coming back.'],
        ['p', 'Daily Review gathers the due cards from all your decks into one queue, so you never have to decide which deck to open.'],
        ['facts', [['Scheduler', 'FSRS'], ['Memory target', '90% by default'], ['New cards a day', '20 by default'], ['Reviews a day', '200 by default']]],
      ] },
      { id: 'start', title: 'Run your review', blocks: [
        ['steps', [
          'Press {kbd:study.dailyReview}, click {ui:Start Daily Review} on Overview, or click the **Daily Review** card at the top of the decks sidebar.',
          'Answer the question, then press {key:Space} or click the check or show-answer button.',
          'Rate how well you remembered it. Each button shows when the card will come back, like **10m**, **3d** or **1.5mo**.',
          'Keep going until you see **All Caught Up for Today!**',
        ]],
        ['try', 'flip-card', 'Three sample cards to review. Flip each one, rate it, and see when it would come back. Nothing here touches your real decks.'],
        ['table', ['Rating', 'Key', 'Use it when'], [
          ['**Again**', '{key:1}', 'You got it wrong or blanked.'],
          ['**Hard**', '{key:2}', 'You got there, but it was a struggle.'],
          ['**Good**', '{key:3}', 'You remembered it with normal effort.'],
          ['**Easy**', '{key:4}', 'You knew it instantly.'],
        ]],
        ['p', 'PolyKit highlights a suggested rating: **Good** if you answered correctly or only revealed the card, **Again** if you answered wrong. Press Enter to accept it.'],
        ['tip', 'A card you rate **Again**, or one due back within 15 minutes, is slipped back into the queue three cards later, so you see it again in the same sitting.', 'Missed one?'],
        ['p', 'When the queue is done you can choose {ui:Practice All Cards}, {ui:Refresh Due Queue} or {ui:Start Exam Mode}. The pill at the top, like **12/20 new · 80/200 rev**, shows how much of today\'s budget you have used.'],
      ] },
      { id: 'order', title: 'What goes in the queue', blocks: [
        ['list', [
          'Cards you are still learning and cards that are due come first. Decks linked to an exam go ahead of the rest, the soonest exam first.',
          'New cards fill what is left of **New Cards Per Day**. New cards count towards **Daily Review Goal** too.',
          'Paused decks are left out completely.',
        ]],
        ['p', 'Each deck has a **Scheduling Priority** that changes how it is reviewed:'],
        ['table', ['Priority', 'Effect'], [
          ['**Exam**', 'Memory target raised by 3 points (up to 95%), and no card is pushed past the exam. New cards are paced to finish before it.'],
          ['**Studying**', 'The normal daily cadence. This is the default.'],
          ['**Maintaining**', 'Memory target lowered by 5 points (never under 80%), and no new cards in Daily Review. Good for finished courses.'],
          ['**Paused**', 'Left out of Daily Review and course sessions until you change it back.'],
        ]],
        ['open', 'study', 'Set a deck\'s priority', 'practice'],
      ] },
      { id: 'exam-pacing', title: 'Pace a deck for an exam', blocks: [
        ['p', 'Link a deck to an exam and PolyKit spreads its unseen cards over the days you have left, so every card is introduced before exam day with a day to spare.'],
        ['steps', [
          'Open the deck and set its priority to **Exam**. The {ui:Link an Exam Task} sheet opens.',
          'Choose {ui:Link Existing Exam}, or {ui:Create New Exam} with a title, a date (a week ahead by default), an optional time and the course.',
          'Click {ui:Link & Set Exam Priority}.',
        ]],
        ['p', 'A banner above the deck shows the plan, for example **IT6012 Final (12d left): 9 new/day across 98 remaining unseen cards**, tagged **Exam Priority Active**.'],
        ['list', [
          'New cards a day is the unseen cards divided by the days left minus one, rounded up. An exam with no time set counts as due at 23:59.',
          'With several decks on one exam, the daily total is split by how many unseen cards each has, and their new cards take turns in the queue.',
          'Exam cards can go over **New Cards Per Day**, but never over **Daily Review Goal**.',
          'An Exam deck with no linked exam uses a 14-day window.',
        ]],
        ['note', 'When you create or change an exam task with linked decks, those decks switch to Exam priority by themselves, unless they are paused.'],
      ] },
      { id: 'settings', title: 'Tune the schedule', blocks: [
        ['p', 'Open **Settings**, then **Study**, or click {ui:⚙ Study Settings} in the Decks ribbon.'],
        ['table', ['Setting', 'Default', 'What it does'], [
          ['Target Memory Rate (%)', '90', 'How likely you are to remember a card when it comes due (70 to 99). Higher means more reviews.'],
          ['New Cards Per Day', '20', 'Unseen cards introduced each day (0 to 500).'],
          ['Daily Review Goal', '200', 'The most reviews a day, new cards included (1 to 2000).'],
          ['Longest Wait Between Reviews', '36500 days', 'The longest gap a card can get. Lower it before finals.'],
          ['Slightly vary review dates', 'On', 'Spreads cards studied together over nearby days.'],
          ['Same-day retry steps', 'On', 'Shows missed and new cards again a few minutes later.'],
        ]],
        ['p', 'You can also pick the **Default Study Scope**, **Default Course**, **Default Mode** and **Default Queue**. Under **Advanced Scheduling Weights (Optional)** you can paste your own FSRS weights; they are used only if you enter exactly 17, 19 or 21 numbers. Click {ui:Save Study Settings} when you are done, or {ui:Reset Defaults} to start over.'],
      ] },
      { id: 'keys', title: 'Shortcuts and where it is kept', blocks: [
        ['keys', [
          ['study.dailyReview', 'Start Daily Review from anywhere'],
          ['key:Space', 'Reveal or check the answer'],
          ['key:1–4', 'Rate the card'],
          ['key:Enter', 'Accept the suggested rating'],
          ['study.pomodoro', 'Show or hide the focus timer'],
        ]],
        ['p', 'Your decks and review history are saved on this computer, in `study_decks.json` and `study_review_logs.json` in PolyKit\'s data folder.'],
      ] },
    ],
    related: ['decks', 'practice-exam', 'study-hub', 'tasks'],
  },
  {
    id: 'decks',
    group: 'study',
    title: 'Decks',
    kicker: 'Question banks',
    guide: 'Already did the Moodle quizzes? Pull Quiz turns your attempts into a deck.',
    icon: 'stack',
    summary: 'Make decks by hand, pull your Moodle quiz attempts into them, or build them from your notes. Then tag, prioritise, merge, export and share them.',
    open: { view: 'study', section: 'practice', label: 'Open decks' },
    keywords: ['deck', 'import', 'export', 'quiz', 'tags', 'merge', 'trash', 'pdf', 'polydeck', 'moodle', 'question bank'],
    sections: [
      { id: 'make', title: 'Make a deck', blocks: [
        ['p', 'A deck is a set of questions for one course or topic. Open the {ui:Decks} tab in the Study Hub and click {ui:New Deck}.'],
        ['showme', 'deck-new', 'Show me New Deck'],
        ['table', ['Field', 'What to put'], [
          ['Deck Title', 'A name you will recognise, like **Midterm 1 Revision**.'],
          ['Associated Course', 'Pick one of your courses, **GENERAL** for mixed topics, or type a custom code of up to 16 characters.'],
          ['Scheduling Priority', '**Exam**, **Studying**, **Maintaining** or **Paused**. See [[daily-review]].'],
          ['Tags', 'Comma-separated, like `midterm, week1-4`. Search for them later with `#`.'],
          ['Description', 'Optional: what weeks or topics it covers.'],
        ]],
        ['p', 'Click {ui:Save Deck}, or press Enter in the title. Then click {ui:+ Add Card} to write questions. Every kind is in [[question-types]].'],
        ['tip', 'Writing `front :: back` lines in a notebook page makes flashcards automatically, in that notebook\'s own deck. See [[notebook-cards]].', 'Faster: from your notes'],
      ] },
      { id: 'quizzes', title: 'Pull your Moodle quizzes', blocks: [
        ['p', 'Turn quizzes you have already attempted into a question bank, with the right answers where Moodle shows them.'],
        ['steps', [
          'Click {ui:Pull Quiz} in the sidebar (or {ui:Pull Quizzes} on Overview).',
          'Pick a **Moodle Course** and click {ui:Load Quizzes & Attempts}.',
          'Choose {ui:Add to Existing Deck} or {ui:Create New Deck}. A new deck is named after the course, like **IT6011 Quiz Question Bank**, and tagged `quiz-bank`.',
          'Tick the attempts you want and click {ui:Import Selected Attempts}.',
        ]],
        ['showme', 'deck-pull-quiz', 'Show me Pull Quiz'],
        ['p', 'A message tells you how many questions were imported, filled in from another attempt, or skipped as duplicates. Attempts whose review Moodle hides are skipped.'],
        ['note', 'You need to be signed in to Moodle. **Quiz Import Behavior** and **Auto-remove duplicate quiz questions** in the Study settings set the defaults for this sheet.'],
      ] },
      { id: 'organise', title: 'Find and organise', blocks: [
        ['p', 'The sidebar lists every deck, Exam decks first. Exam decks show a pill with the days left, like **Exam · 9d**.'],
        ['list', [
          'Search by title, course code or `#tag`, or use the course and tag filters. While a filter is on, a {ui:Study} button studies every deck it shows.',
          'Rename with {key:F2}, {ui:Edit} in the ribbon, or **Rename** in a deck\'s menu (titles up to 120 characters).',
          'Right-click a deck, or use its ⋯ button, for **Copy ID**, **Copy AI Prompt**, **Link Exam…**, **Rename**, **Select**, **Export** and **Move to Trash**.',
          '{ui:+ Reminder} under {ui:More ▾} makes a task, **Practice:** and the deck name, due tomorrow.',
        ]],
        ['p', 'The ribbon groups the deck tools: **View** ({ui:Sidebar}), **Deck** (priority, {ui:Edit}, {ui:Copy ID}, {ui:More ▾}), **Study**, **Transfer** ({ui:Import}, {ui:Export ▾}) and **Session**. The Deck tools work when exactly one deck is open.'],
        ['launch', [['tag: ', 'Find notes and decks by tag'], ['course: ', 'Everything for one course']]],
      ] },
      { id: 'select', title: 'Select, merge and study together', blocks: [
        ['p', 'Click {ui:Select}, or {os:Ctrl|Command}+click decks, to pick several. Shift+click selects a range. The bar then offers {ui:All Visible}, {ui:Clear}, {ui:Study Selected}, {ui:Merge}, {ui:Delete} and {ui:Export ▾}.'],
        ['steps', [
          'Select two or more decks and click {ui:Merge}.',
          'Set the **Merged Deck Title** (the first two titles joined with + by default) and the **Course Code**.',
          'Leave {ui:Deduplicate overlapping questions while preserving FSRS history} on so repeats become one card that keeps its progress.',
          'Untick {ui:Delete original source decks after merging} if you want to keep the originals, then click {ui:Merge Decks}.',
        ]],
        ['p', 'Tags are combined, and the merged deck is Exam priority if any of the originals was.'],
        ['showcase', 'deck-merge', 'Turn on {ui:Select}, pick two decks and press {ui:Merge}. After {ui:Merge Decks}, the two fold into one deck that keeps the Exam priority, with repeated questions counted once.'],
      ] },
      { id: 'share', title: 'Import, export and share', blocks: [
        ['table', ['Format', 'What you get'], [
          ['Deck file', 'A `.polydeck` file with every question and its pictures, saved to Downloads by default. It does not carry your review history, so whoever imports it starts fresh.'],
          ['PDF document', 'A printable sheet of the questions, then an **Answer key** with explanations. Options are shuffled the same way every time, and maths written in LaTeX is typeset. It ends with a small Made with PolyKit line, which {ui:Credit PolyKit in PDFs} in {ui:Settings → General} turns off.'],
        ]],
        ['p', 'Use {ui:Import} under **Transfer** to add a deck from a `.polydeck` file, or double-click the file on your computer. Decks saved by older versions as `.polydeck.json` still import. Exporting several decks asks where to save each one.'],
        ['tip', '{ui:Copy ID} copies the deck ID for an AI app connected to PolyKit. Its ▾ adds ready prompts, like **Prompt: flashcards from my notes** and **Prompt: exam-style MCQs**. See [[ai-mcp]].', 'Let your AI fill a deck'],
      ] },
      { id: 'trash', title: 'Trash and keys', blocks: [
        ['p', 'Deleting a deck moves it to **Trash** at the bottom of the sidebar, where it stays for 30 days. Use **Restore** to bring it back, **×** to delete one for good, or **Empty Trash**. Both of those ask first. Decks older than 30 days are cleared when PolyKit starts.'],
        ['table', ['Key in the deck list', 'Does'], [
          ['Up and Down arrows', 'Move between decks.'],
          ['{key:F2}', 'Rename the deck.'],
          ['{os:Delete|Delete or Command+Backspace}', 'Move it to Trash.'],
          ['{key:Escape}', 'Clear the selection.'],
        ]],
      ] },
    ],
    related: ['question-types', 'daily-review', 'notebook-cards', 'quizzes-grades'],
  },
  {
    id: 'question-types',
    group: 'study',
    title: 'Question types',
    kicker: '15 ways to ask',
    icon: 'shapes',
    summary: 'From flashcards and multiple choice to code that runs, drag and drop and pins on a diagram: all 15 question types, how to write each one and how it is marked.',
    open: { view: 'study', section: 'practice', label: 'Open decks' },
    keywords: ['mcq', 'cloze', 'coderunner', 'matching', 'ordering', 'numerical', 'calculated', 'drag and drop', 'markers', 'essay', 'true false', 'short answer', 'diagram'],
    sections: [
      { id: 'write', title: 'Write a question', blocks: [
        ['p', 'PolyKit supports Moodle\'s question types plus CodeRunner, so quizzes pulled from Moodle keep their shape. Each type has its own editor and its own interactive widget when you study.'],
        ['steps', [
          'Open a deck and click {ui:+ Add Card}.',
          'Pick the **Question Type**, then fill in **Question / Prompt** and the fields for that type. Add an image by uploading, dropping or pasting it.',
          'Add an optional **Explanation / Feedback** so you learn why when you get it wrong.',
          'Click {ui:Save Question}. If you close with unsaved changes, PolyKit asks first.',
        ]],
        ['open', 'study', 'Open decks', 'practice'],
      ] },
      { id: 'basics', title: 'Recall and choice', blocks: [
        ['table', ['Type', 'How you write it', 'How it is marked'], [
          ['**Flashcard**', 'A front and a back.', 'You check yourself.'],
          ['**Multiple Choice**', 'At least two options. Tick every correct one; more than one makes it multi-select.', 'Your picks must match exactly.'],
          ['**True / False**', 'Set the correct answer.', 'Automatically.'],
          ['**Short Answer**', 'Accepted answers, separated by commas.', 'Exact match, ignoring capitals unless you tick **Case-sensitive matching**.'],
          ['**Essay**', 'A model answer.', 'You check yourself.'],
        ]],
      ] },
      { id: 'numbers', title: 'Numbers and formulas', blocks: [
        ['table', ['Type', 'How you write it', 'How it is marked'], [
          ['**Numerical**', '**Exact Number**, **± Tolerance** (0.01 by default) and an optional **Unit**.', 'Within the tolerance. If you type a unit, it must match.'],
          ['**Calculated**', 'A formula like `{width} * {height}`, plus **Wildcard Variables** with a range and decimals.', 'Fresh numbers each time, checked against the formula.'],
        ]],
        ['p', 'While practising a Calculated question, {ui:↻ New Values} draws new numbers and {ui:Show Formula & Answer} reveals the working. In an exam the numbers stay fixed for the whole attempt.'],
      ] },
      { id: 'text', title: 'Fill in and arrange', blocks: [
        ['table', ['Type', 'How you write it', 'You answer by'], [
          ['**Matching Pairs**', 'Left terms and their right answers, with {ui:+ Add Pair}.', 'Choosing a match for each term.'],
          ['**Embedded Answers (Cloze)**', 'Text with {ui:+ Text Blank}, {ui:+ Dropdown Blank} or {ui:+ Number Blank} where the gaps go.', 'Filling each gap.'],
          ['**Select Missing Words**', 'Text with `{{1}}`, `{{2}}` gaps and the words for each.', 'Picking a word from a dropdown per gap.'],
          ['**Drag & Drop into Text**', 'Gapped text plus optional **Extra Distractors**, in colour-coded groups.', 'Dragging word chips into the gaps, or clicking to place them. ∞ marks a word you can use again.'],
          ['**Ordering**', 'The steps in the right order.', 'Dragging the steps, or using the ↑ and ↓ buttons. Marked by exact position.'],
        ]],
      ] },
      { id: 'diagrams', title: 'Diagrams', blocks: [
        ['cards', [
          ['grid', 'Drag & Drop onto Image', 'Upload a diagram, click it to place target zones, and add the items that belong in them. You drag each item to its zone.'],
          ['compass', 'Drag & Drop Markers', 'Add markers and how many of each can be placed (0 for unlimited). You pick a marker and click the image to drop a pin; click a pin to lift it.'],
        ]],
        ['p', 'Both have {ui:↺ Reset Items} to put everything back, and {ui:🔍 Zoom} to open the diagram large. In the zoom view use −, **Fit**, **135%**, **185%**, **250%** and +, or {os:Ctrl|Command} with the scroll wheel, from 50% to 400%. Press {key:Escape} or click outside to close it. You can click a picture in any question to zoom it too.'],
        ['tip', 'Stuck on a marker question? {ui:Show Targets} reveals where each pin belongs.'],
      ] },
      { id: 'code', title: 'CodeRunner', blocks: [
        ['p', 'CodeRunner questions ask you to write a program. PolyKit runs it against the question\'s test cases and shows which pass. Use {ui:Run examples} to try the sample tests, {ui:Check} to mark it, {ui:Reset} to start over and {ui:Show answer} for the sample solution.'],
        ['p', 'In practice the suggested rating follows your tests: all passing suggests **Good**, at least half suggests **Hard**, fewer suggests **Again**. In an exam you mark CodeRunner answers yourself.'],
        ['warn', 'Your code runs on this computer with your own account\'s permissions, in a temporary folder with a time limit, but with no sandbox. The first time, PolyKit asks **Run code on this computer?** and runs nothing until you click {ui:I understand, run it}. Only run code you trust.'],
      ] },
    ],
    related: ['decks', 'practice-exam', 'daily-review'],
  },
  {
    id: 'practice-exam',
    group: 'study',
    title: 'Practice and Exam mode',
    kicker: 'Test yourself',
    icon: 'exam',
    summary: 'Practise a deck at your own pace with instant feedback, run a timed mock exam with a grade and a full review at the end, or browse every card in the Question Bank.',
    open: { view: 'study', section: 'practice', label: 'Open decks' },
    hero: { showcase: 'exam-mode', caption: 'A timed mock exam: answer each question, submit, and get your grade with every wrong answer marked for review.' },
    keywords: ['practice', 'exam', 'mock', 'timed', 'score', 'grade', 'flag', 'question bank', 'full screen', 'history', 'retake'],
    sections: [
      { id: 'modes', title: 'Three ways to study a deck', blocks: [
        ['cards', [
          ['play', 'Practice', 'One card at a time with instant feedback and a rating that schedules the card.'],
          ['timer', 'Exam Mode', 'A timed test. Answer everything, submit, then get a grade and a review of every answer.'],
          ['search', 'Question Bank', 'Every card in a list, to search, edit, delete or reset.'],
        ]],
        ['p', 'Pick the mode in the **Study** group of the ribbon, or press {key:Alt+1}, {key:Alt+2} or {key:Alt+3}. Choose {ui:Due Today} to study only what is scheduled, or {ui:All Cards} to go through everything.'],
        ['open', 'study', 'Open decks', 'practice'],
      ] },
      { id: 'practice', title: 'Practice', blocks: [
        ['steps', [
          'Answer the question in its widget.',
          'Press {key:Space} to check or reveal the answer, and read the explanation.',
          'Rate yourself from {key:1} to {key:4}, or press Enter for the suggested rating.',
        ]],
        ['p', 'Use {ui:← Previous} and {ui:Next Question →} (or the arrow keys) to move around, and {ui:Shuffle Queue} or {key:S} to mix up the order. Each card also has **Edit**, **Delete** and, once reviewed, **Reset** to send it back to new.'],
        ['tip', 'The {ui:All Question Types} filter limits a session to the types you choose, like only MCQs ahead of a multiple-choice quiz.'],
      ] },
      { id: 'exam', title: 'Run a mock exam', blocks: [
        ['steps', [
          'Switch to Exam Mode. The timer starts at 00:00 and counts up, with no time limit.',
          'Answer the questions. Press {key:F} or click {ui:⚐ Flag} to mark one to come back to.',
          'Move with the arrow keys, the dots along the top, or the buttons. On the last question, Next becomes {ui:Review / Submit Exam}.',
          'Click {ui:Finish & Submit}. PolyKit shows how many you answered, left blank and flagged, and the time, then asks you to confirm.',
        ]],
        ['p', 'The bar shows **N / N answered**. Click the flagged count to jump to the next flagged question. {ui:Restart Exam} clears your answers and flags after asking.'],
        ['note', 'With {ui:Update review schedule} on (the default), submitting also schedules your cards: right answers count as **Good** and wrong ones as **Again**. Turn it off to take a mock without touching your review plan.', 'Exams feed your schedule'],
      ] },
      { id: 'results', title: 'Your grade and review', blocks: [
        ['p', 'Your score is the share of auto-marked questions you got right, shown with a letter grade, like **86% (A-)**.'],
        ['table', ['Score at least', 'Grade'], [
          ['95%', 'A+'], ['90%', 'A'], ['85%', 'A-'], ['80%', 'B+'], ['75%', 'B'],
          ['70%', 'B-'], ['65%', 'C+'], ['60%', 'C'], ['Below 60%', 'F'],
        ]],
        ['list', [
          'Filter the review by **All**, **Incorrect** or **⚑ Flagged**.',
          'Flashcards, essays and questions without an answer key are yours to mark with {ui:Got It ✓} or {ui:Missed ✗}.',
          '{ui:Practice Missed →} drills just the ones you got wrong. {ui:Retake Exam} starts again.',
        ]],
        ['p', 'Each deck keeps its last three attempts. {ui:Review History} in the **Session** group lists them with score, date, time taken and right and wrong counts, so you can reopen one or start a new exam.'],
      ] },
      { id: 'bank', title: 'Question Bank', blocks: [
        ['p', 'Click {ui:Question Bank} or press {key:Alt+3} to see every card in the deck. Search prompts, answers, source decks or quiz names, then **Edit**, **Delete** or **Reset Progress** on any card.'],
        ['p', '{ui:Select All Visible} works on the whole filtered list: {ui:Reset Progress} sends them all back to new, and {ui:Delete Selected} removes them after asking.'],
      ] },
      { id: 'focus', title: 'Full screen and shortcuts', blocks: [
        ['p', 'Click {ui:⛶ Full Screen} or press {kbd:study.fullscreen} to hide everything but the card. A thin bar shows the mode, {ui:Review History} and {ui:✕ Exit Full Screen}; {key:Escape} also leaves. While studying, {key:Shift+F} toggles it too.'],
        ['keys', [
          ['study.fullscreen', 'Full screen while studying'],
          ['key:Alt+1', 'Practice'],
          ['key:Alt+2', 'Exam Mode'],
          ['key:Alt+3', 'Question Bank'],
          ['key:Space', 'Check or reveal'],
          ['key:F', 'Flag a question in an exam'],
        ]],
        ['p', 'These keys are ignored while you type in a field or while a sheet is open. Leaving a running exam asks **Leave this exam?** first, so a stray click never loses your answers. Everything stays on this computer.'],
      ] },
    ],
    related: ['question-types', 'daily-review', 'decks', 'pomodoro'],
  },
  ]);
})(typeof window !== 'undefined' ? window : globalThis);

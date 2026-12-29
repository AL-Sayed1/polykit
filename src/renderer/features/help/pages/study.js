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
        ['p', 'Choose **Study Hub** in the sidebar. Three tabs sit at the top: {ui:Overview}, {ui:Notebooks} and {ui:Decks}.'],
        ['cards', [
          ['repeat', 'Today\'s review', 'A ring that fills as you work through today\'s cards, with your streak beside it.'],
          ['calendar', 'Exam and quiz radar', 'Your exams, quizzes and assignments ahead, each with the deck that helps you prepare.'],
          ['pen', 'Today\'s journal', 'Add a line without leaving the Overview, and pick up the pages you wrote last.'],
          ['chart', 'Course and deck mastery', 'How much of each course you have truly learned, one ring per course.'],
        ]],
        ['p', 'The ribbon on Overview has the quick starts, like {ui:New Page}, {ui:New Deck} and {ui:Start Daily Review}.'],
      ] },
      { id: 'today', title: 'Today\'s review and your streak', blocks: [
        ['p', 'The ring fills as you work through today\'s cards.'],
        ['table', ['Count', 'What it means'], [
          ['**New**', 'Cards you have never studied, up to today\'s new-card limit.'],
          ['**Learning**', 'Cards you met recently that come back within the day.'],
          ['**Due**', 'Cards whose next review date has arrived.'],
        ]],
        ['steps', [
          'Click {ui:Start Daily Review}. The button shows how many cards are left.',
          'Work through the queue. The ring and the counts update as you go.',
          'When nothing is left, you are all caught up for today.',
        ]],
        ['p', 'Next to the ring, the streak counts the days in a row on which you reviewed at least one card, and seven bars show how many cards you reviewed on each of the last seven days.'],
        ['note', 'The streak reads **0d** until you review your first card of the day. One card is enough to keep it alive, and long streaks earn badges.', 'Keep it alive'],
      ] },
      { id: 'radar', title: 'The exam and quiz radar', blocks: [
        ['p', 'The radar lists what is coming up, soonest first, under **Today**, **This week** and **Later**. It holds your exams plus quizzes and assignments from your course addon, and anything close is highlighted.'],
        ['p', 'Each item has {ui:Study} to drill its deck, {ui:Make a deck} when it has none yet, and {ui:Notes} to open that course\'s notebook.'],
        ['launch', [['+exam ', 'Add an exam'], ['quiz: ', 'Find a course quiz']]],
      ] },
      { id: 'mastery', title: 'Course and deck mastery', blocks: [
        ['p', 'Each course gets a ring showing how much of it you have mastered. It only grows when knowledge really sticks, not when you cram.'],
        ['p', '{ui:Study} beside a course studies all of its decks at once. Click a deck row to study just that deck.'],
        ['tip', 'The {ui:Study} buttons on Overview open every card in the deck, not just the due ones. For the scheduled queue, use {ui:Start Daily Review}.', 'Cram or review'],
      ] },
      { id: 'journal', title: 'Journal and recent pages', blocks: [
        ['p', 'Type into **Today\'s journal** and press Enter, or click {ui:Add}. The last few lines show underneath, and clicking them opens the full journal. From any screen, {kbd:notebook.quickCapture} adds a line too.'],
        ['p', '**Continue writing** lists the pages you edited last, so you can pick up where you left off. More in [[journal-links]].'],
      ] },
      { id: 'keys', title: 'Shortcuts', blocks: [
        ['keys', [
          ['study.dailyReview', 'Start today\'s review from anywhere'],
          ['notebook.quickCapture', 'Add a line to today\'s journal'],
          ['study.pomodoro', 'Show or hide the focus timer'],
        ]],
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
        ['tip', 'A card you rate **Again** comes back a few cards later, so you get another go in the same sitting.', 'Missed one?'],
        ['p', 'When the queue is done you can keep going with {ui:Practice All Cards} or {ui:Start Exam Mode}.'],
      ] },
      { id: 'order', title: 'What goes in the queue', blocks: [
        ['list', [
          'Cards you are still learning and cards that are due come first. Decks linked to an exam go ahead of the rest, the soonest exam first.',
          'Then a handful of new cards, up to your daily limit.',
          'Paused decks are left out completely.',
        ]],
        ['p', 'Each deck has a **Scheduling Priority** that changes how it is reviewed:'],
        ['table', ['Priority', 'Effect'], [
          ['**Exam**', 'Reviews a little more often, and paces new cards so you finish before the exam.'],
          ['**Studying**', 'The normal daily cadence. This is the default.'],
          ['**Maintaining**', 'Fewer reviews and no new cards. Good for finished courses.'],
          ['**Paused**', 'Left out until you change it back.'],
        ]],
        ['open', 'study', 'Set a deck\'s priority', 'practice'],
      ] },
      { id: 'exam-pacing', title: 'Pace a deck for an exam', blocks: [
        ['p', 'Link a deck to an exam and PolyKit spreads its unseen cards over the days you have left, so every card is introduced before exam day with a day to spare.'],
        ['steps', [
          'Open the deck and set its priority to **Exam**. The {ui:Link an Exam Task} sheet opens.',
          'Choose {ui:Link Existing Exam}, or {ui:Create New Exam} with a title and a date.',
          'Click {ui:Link & Set Exam Priority}.',
        ]],
        ['p', 'A banner above the deck shows the plan, like how many days are left and how many new cards a day keep you on track. Several decks can share one exam, and PolyKit splits the work between them.'],
        ['note', 'When you create or change an exam task with linked decks, those decks switch to Exam priority by themselves, unless they are paused.'],
      ] },
      { id: 'settings', title: 'Tune the schedule', blocks: [
        ['p', 'Open **Settings**, then **Study**, or click {ui:⚙ Study Settings} in the Decks ribbon.'],
        ['list', [
          '**Target Memory Rate**: higher means you remember more, but review more often.',
          '**New Cards Per Day** and **Daily Review Goal**: how much new material and how many reviews a day.',
          '**Longest Wait Between Reviews**: lower it before finals so nothing drifts too far away.',
        ]],
        ['p', 'Happy with the defaults? Leave them. They suit most students. {ui:Restore Defaults} puts them back if you experiment.'],
      ] },
      { id: 'keys', title: 'Shortcuts', blocks: [
        ['keys', [
          ['study.dailyReview', 'Start Daily Review from anywhere'],
          ['key:Space', 'Reveal or check the answer'],
          ['key:1–4', 'Rate the card'],
          ['key:Enter', 'Accept the suggested rating'],
          ['study.pomodoro', 'Show or hide the focus timer'],
        ]],
      ] },
    ],
    related: ['decks', 'practice-exam', 'study-hub', 'tasks'],
  },
  {
    id: 'decks',
    group: 'study',
    title: 'Decks',
    kicker: 'Question banks',
    guide: 'Already did the course quizzes? Pull Quiz turns your attempts into a deck.',
    icon: 'stack',
    summary: 'Make decks by hand, pull your course quiz attempts into them, or build them from your notes. Then tag, prioritise, merge, export and share them.',
    open: { view: 'study', section: 'practice', label: 'Open decks' },
    keywords: ['deck', 'import', 'export', 'quiz', 'tags', 'merge', 'trash', 'pdf', 'polydeck', 'lms', 'question bank'],
    sections: [
      { id: 'make', title: 'Make a deck', blocks: [
        ['p', 'A deck is a set of questions for one course or topic. Open the {ui:Decks} tab in the Study Hub and click {ui:New Deck}.'],
        ['showme', 'deck-new', 'Show me New Deck'],
        ['p', 'Give it a title you will recognise, like **Midterm 1 Revision**, pick its course, and add tags like `midterm` if you want to find it with `#` later. Its priority is explained in [[daily-review]].'],
        ['p', 'Click {ui:Save Deck}, or press Enter in the title. Then click {ui:+ Add Card} to write questions. Every kind is in [[question-types]].'],
        ['tip', 'Writing `front :: back` lines in a notebook page makes flashcards automatically, in that notebook\'s own deck. See [[notebook-cards]].', 'Faster: from your notes'],
      ] },
      { id: 'quizzes', title: 'Pull your course quizzes', blocks: [
        ['p', 'Turn quizzes you have already attempted into a question bank, with the right answers where the course site shows them. This comes with a course addon.'],
        ['steps', [
          'Click {ui:Pull Quiz} in the sidebar (or {ui:Pull Quizzes} on Overview).',
          'Pick a course and load its quizzes and attempts.',
          'Choose {ui:Add to Existing Deck} or {ui:Create New Deck}.',
          'Tick the attempts you want and click {ui:Import Selected Attempts}.',
        ]],
        ['note', 'You need to be signed in to your course site. Duplicate questions are skipped, and attempts whose review the course site hides cannot be imported.'],
      ] },
      { id: 'organise', title: 'Find and organise', blocks: [
        ['p', 'The sidebar lists every deck, Exam decks first. Exam decks show a pill with the days left, like **Exam · 9d**.'],
        ['list', [
          'Search by title, course code or `#tag`, or press the filter button beside the search box to pick a course or a tag. While a filter is on, a {ui:Study} button studies every deck it shows.',
          'Rename with {key:F2}, {ui:Edit} in the ribbon, or **Rename** in a deck\'s menu.',
          'Right-click a deck, or use its ⋯ button, for **Copy ID**, **Copy AI Prompt**, **Link Exam…**, **Rename**, **Select**, **Export** and **Move to Trash**.',
          '{ui:+ Reminder} under {ui:More ▾} makes a task, **Practice:** and the deck name, due tomorrow.',
        ]],
        ['launch', [['tag: ', 'Find notes and decks by tag'], ['course: ', 'Everything for one course']]],
      ] },
      { id: 'select', title: 'Select, merge and study together', blocks: [
        ['p', 'Click {ui:Select}, or {os:Ctrl|Command}+click decks, to pick several. Shift+click selects a range. The bar then offers {ui:All Visible}, {ui:Clear}, {ui:Study Selected}, {ui:Merge}, {ui:Delete} and {ui:Export ▾}.'],
        ['steps', [
          'Select two or more decks and click {ui:Merge}.',
          'Name the merged deck and pick its course.',
          'Leave {ui:Deduplicate overlapping questions while preserving FSRS history} on so repeats become one card that keeps its progress.',
          'Untick {ui:Delete original source decks after merging} if you want to keep the originals, then click {ui:Merge Decks}.',
        ]],
        ['p', 'Tags are combined, and the merged deck is Exam priority if any of the originals was.'],
        ['showcase', 'deck-merge', 'Turn on {ui:Select}, pick two decks and press {ui:Merge}. After {ui:Merge Decks}, the two fold into one deck that keeps the Exam priority, with repeated questions counted once.'],
      ] },
      { id: 'share', title: 'Import, export and share', blocks: [
        ['table', ['Format', 'What you get'], [
          ['Deck file', 'A `.polydeck` file with every question and its pictures. It does not carry your review history, so whoever imports it starts fresh.'],
          ['PDF document', 'A printable sheet of the questions, then an **Answer key** with explanations. Perfect for revising on paper.'],
        ]],
        ['p', 'Use {ui:Import} under **Transfer**. {ui:Deck file…} adds a deck from a `.polydeck` file. You can also double-click the file on your computer.'],
        ['p', '{ui:Paste or open a list…} turns a list into flashcards. Each line is one card: the front, then a tab, comma, semicolon or dash, then the back.'],
        ['steps', [
          'In Quizlet, open your set, choose **Export** and copy the text. In a spreadsheet, copy the two columns, or save the sheet as CSV.',
          'In Study Hub, click {ui:Import}, then {ui:Paste or open a list…}. Paste the text, or click {ui:Choose File…}.',
          'Look at the preview. If the sides are split in the wrong place, click {ui:Split in the wrong place?} and choose what is between them.',
          'Choose a new deck or one you have, then click {ui:Import}. Cards the deck already has are left out.',
        ]],
        ['tip', '{ui:Copy ID} copies the deck ID for an AI app connected to PolyKit. Its ▾ adds ready prompts, like **Prompt: flashcards from my notes** and **Prompt: exam-style MCQs**. See [[ai-mcp]].', 'Let your AI fill a deck'],
      ] },
      { id: 'trash', title: 'Trash', blocks: [
        ['p', 'Deleting a deck moves it to **Trash** at the bottom of the sidebar for 30 days. Use **Restore** to bring it back, with all its progress.'],
      ] },
    ],
    related: ['question-types', 'daily-review', 'notebook-cards'],
  },
  {
    id: 'question-types',
    group: 'study',
    title: 'Question types',
    kicker: '{fact:questionTypeCount} ways to ask',
    icon: 'shapes',
    summary: 'From flashcards and multiple choice to code that runs, drag and drop and pins on a diagram: all {fact:questionTypeCount} question types, how to write each one and how it is marked.',
    open: { view: 'study', section: 'practice', label: 'Open decks' },
    keywords: ['mcq', 'cloze', 'marks', 'weight', 'matching', 'ordering', 'numerical', 'calculated', 'drag and drop', 'markers', 'essay', 'true false', 'short answer', 'diagram'],
    sections: [
      { id: 'write', title: 'Write a question', blocks: [
        ['p', 'PolyKit supports the question types course quizzes use, so pulled quizzes keep their shape. Addons add more, such as **CodeRunner** for programming questions (Help → Addons). Each type has its own editor and its own interactive widget when you study.'],
        ['steps', [
          'Open a deck and click {ui:+ Add Card}.',
          'Pick the **Question Type**, then fill in **Question / Prompt** and the fields for that type. Add an image by uploading, dropping or pasting it. {ui:+ Picture in the answer} adds one that stays hidden until the answer shows.',
          'Set **Marks in Exam Mode** if the question is worth more or less than 1. Pulled questions keep the marks the quiz gave them.',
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
          ['**Numerical**', '**Exact Number**, **± Tolerance** and an optional **Unit**.', 'Within the tolerance. If you type a unit, it must match.'],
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
        ['p', 'Both have {ui:↺ Reset Items} to put everything back, and {ui:🔍 Zoom} to open the diagram large. You can click a picture in any question to zoom it too.'],
        ['tip', 'Stuck on a marker question? {ui:Show Targets} reveals where each pin belongs.'],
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
          'Switch to Exam Mode. A timer counts up, with no time limit.',
          'Answer the questions. Press {key:F} or click {ui:⚐ Flag} to mark one to come back to.',
          'Move with the arrow keys, the dots along the top, or the buttons. On the last question, Next becomes {ui:Review / Submit Exam}.',
          'Check what you left blank or flagged, then click {ui:Finish & Submit}.',
        ]],
        ['p', 'Click the flagged count to jump to the next flagged question.'],
        ['note', 'With {ui:Update review schedule} on (the default), submitting also schedules your cards: right answers count as **Good** and wrong ones as **Again**. Turn it off to take a mock without touching your review plan.', 'Exams feed your schedule'],
      ] },
      { id: 'results', title: 'Your grade and review', blocks: [
        ['p', 'You get your score as a percentage, and every answer to look back over.'],
        ['list', [
          'Filter the review by **All**, **Incorrect** or **⚑ Flagged**.',
          'Flashcards, essays and questions without an answer key are yours to mark with {ui:Got It ✓} or {ui:Missed ✗}.',
          '{ui:Practice Missed →} drills just the ones you got wrong. {ui:Retake Exam} starts again.',
        ]],
        ['p', '{ui:Review History} keeps your recent attempts, so you can see yourself improving.'],
      ] },
      { id: 'bank', title: 'Question Bank', blocks: [
        ['p', 'Click {ui:Question Bank} or press {key:Alt+3} to see every card in the deck. Search prompts, answers, source decks or quiz names, then **Edit**, **Delete** or **Reset Progress** on any card.'],
        ['p', '{ui:Select All Visible} works on the whole filtered list: {ui:Reset Progress} sends them all back to new, and {ui:Delete Selected} removes them after asking.'],
      ] },
      { id: 'focus', title: 'Full screen and shortcuts', blocks: [
        ['p', 'Click {ui:⛶ Full Screen} or press {kbd:study.fullscreen} to hide everything but the card. {key:Escape} leaves, and the window goes back to how it was.'],
        ['keys', [
          ['study.fullscreen', 'Full screen while studying'],
          ['key:Alt+1', 'Practice'],
          ['key:Alt+2', 'Exam Mode'],
          ['key:Alt+3', 'Question Bank'],
          ['key:Space', 'Check or reveal'],
          ['key:F', 'Flag a question in an exam'],
        ]],
        ['p', 'Leaving a running exam asks first, so a stray click never loses your answers.'],
      ] },
    ],
    related: ['question-types', 'daily-review', 'decks', 'pomodoro'],
  },
  ]);
})(typeof window !== 'undefined' ? window : globalThis);

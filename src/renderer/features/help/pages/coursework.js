// Docs pages: Coursework (Moodle Hub, Offline Vault, assignments, quizzes, class timetable). Format: src/shared/helpDocs.js.
(function attachHelpPagesCoursework(pkRoot) {
  'use strict';
  const Docs = pkRoot.PolyKitHelpDocs || require('../../../../shared/helpDocs.js');

  Docs.addPages([
  {
    id: 'moodle-courses',
    group: 'coursework',
    title: 'Moodle courses',
    kicker: 'Your courses',
    icon: 'cap',
    summary: 'Moodle Hub opens every course with its sections, files, pages, forums, classmates and grades, right inside PolyKit. No browser tabs, no hunting through menus.',
    open: { view: 'moodle', label: 'Open Moodle' },
    keywords: ['moodle', 'courses', 'sections', 'files', 'forum', 'participants', 'lecturer', 'star', 'completion', 'preview', 'hub'],
    sections: [
      { id: 'hub', title: 'Your whole Moodle in one place', blocks: [
        ['p', 'Press {kbd:view.moodle} to open Moodle Hub. Once you are signed in, the bar across the top has six tabs: {ui:Courses}, {ui:Assignments}, {ui:Quizzes}, {ui:Grades}, {ui:Announcements} and {ui:Inbox}. This page covers Courses; the others have pages of their own.'],
        ['p', 'Not signed in yet? Moodle Hub shows {ui:Connect Moodle Account}. Enter your Student ID and password once and PolyKit swaps them for an official Moodle Mobile token, so your password is not stored. More in [[setup]].'],
        ['keys', [
          ['view.moodle', 'Open Moodle Hub'],
          ['key:Alt+1–6', 'Jump to a Moodle Hub tab, in order'],
          ['key:Alt+]', 'Next Moodle Hub tab'],
          ['key:Alt+[', 'Previous Moodle Hub tab'],
        ]],
        ['note', 'The Alt keys only work while Moodle Hub is open and you are signed in. They cannot be changed.'],
      ] },
      { id: 'pick', title: 'Pick a course', blocks: [
        ['p', 'The list on the left holds your courses. Type in {ui:Filter courses or code...} to narrow it, and use the menu next to it to switch between {ui:Current Courses}, {ui:Starred Courses} and {ui:All Enrolled}. Older courses carry a **Past** tag.'],
        ['p', 'Click the star on a row, or {ui:☆ Star} in the course header, to star a course. Stars are saved on Moodle itself, so they match the Moodle website and app.'],
        ['p', 'The course header also has {ui:Keep Offline} (see [[offline-vault]]), {ui:Course Notebook}, {ui:Refresh} and {ui:Moodle Web ↗}. Under it, the lecturer strip shows who teaches the course, with {ui:Copy Email} and {ui:Open Outlook Compose ↗}.'],
        ['tip', 'Drag the edge of the course list to make it wider or narrower, and double-click the edge to reset it. The panel button folds the list away, and {ui:Courses ⟩} brings it back.', 'Make room'],
      ] },
      { id: 'workspace', title: 'Inside a course', blocks: [
        ['p', 'Each course opens on four tabs:'],
        ['cards', [
          ['book', 'Content & Files', 'Every Moodle section as a card that opens and closes, with an item count. Files, folders, pages, books, links and activities are all here.'],
          ['people', 'Forums', 'Pick a forum, read threads, reply, or start a discussion with {ui:+ New Discussion}.'],
          ['people', 'Participants', 'Everyone in the course, with their role. Filter by name or role, and {ui:Message} anyone.'],
          ['chart', 'Course Grades', 'The full grade breakdown for this course, item by item, with the total.'],
        ]],
        ['table', ['On an item', 'What it does'], [
          ['{ui:Preview}', 'Opens the file in PolyKit. PDFs and pictures show inline, and text and code files show as text.'],
          ['{ui:Download}', 'Saves the file where you choose.'],
          ['{ui:Read In-App}', 'Reads a Moodle page without leaving PolyKit. Books get {ui:Read Book In-App} with a button per chapter.'],
          ['{ui:Mark as done}', 'Ticks an activity off on Moodle. Items Moodle ticks for you show **To do** or **✓ Done** instead.'],
          ['{ui:Open Assignment} / {ui:Open Quizzes}', 'Jumps to that item in the Assignments or Quizzes tab.'],
          ['{ui:+ Send to Deck}', 'Turns a quiz\'s attempts into Study Hub cards. See [[quizzes-grades]].'],
        ]],
        ['p', 'Many other activities work in PolyKit too, such as choices ({ui:View / Vote}), feedback, checklists, H5P, and live classes with {ui:Join Live Class ↗} and {ui:Recorded Lectures}. Anything locked shows a 🔒 line saying why.'],
      ] },
      { id: 'preview', title: 'Preview and keep what you read', blocks: [
        ['p', 'The preview opens over your course. For Word, PowerPoint and Excel files it offers {ui:Open in Default App ↗}, so the file opens in your own Office app.'],
        ['p', 'Press {ui:+ Add to Note} in the preview to link the file into the note you have open, or into today\'s journal. {ui:Course Notebook} in the course header opens the notebook for that course in Study Hub, and makes one the first time.'],
        ['tip', 'If you keep the course offline, previews open straight from your computer with no download. See [[offline-vault]].'],
      ] },
      { id: 'talk', title: 'Forums and messages', blocks: [
        ['steps', [
          'Open the {ui:Forums} tab and choose a forum from the menu. Each one shows how many discussions it has.',
          'Press {ui:Open Thread & Reply} on a discussion. Press {ui:Reply} on any post to answer that post, then write and press {ui:Post Reply}.',
          'To message someone, open {ui:Participants}, press {ui:Message} next to their name, write, and press {ui:Send Message}.',
        ]],
        ['warn', 'Posts, replies and messages go to Moodle the moment you press the button. There is no second "are you sure", so read it over first. Announcement forums and locked threads are read-only and show {ui:Read Thread} instead.', 'It sends right away'],
      ] },
    ],
    related: ['offline-vault', 'assignments', 'quizzes-grades', 'notebook-materials'],
  },
  {
    id: 'offline-vault',
    group: 'coursework',
    title: 'Offline Vault and file search',
    kicker: 'Every file, offline',
    guide: 'Keep your courses offline before exam week, and your slides stay searchable anywhere.',
    icon: 'vault',
    summary: 'Keep a course offline and PolyKit downloads its files, keeps them in sync, and reads the words inside your slides, PDFs and sheets so Spotlight can find any line, even with no internet.',
    open: { view: 'moodle', label: 'Open Moodle' },
    hero: { showcase: 'vault-search', caption: 'Keep Offline downloads a course two files at a time into a folder per section. Then a files: search finds the words inside your slides, sheets and PDFs, with no internet needed.' },
    keywords: ['vault', 'offline', 'download', 'search', 'pdf', 'pptx', 'slides', 'sync', 'full text', 'storage', 'folder'],
    sections: [
      { id: 'why', title: 'Why keep a course offline', blocks: [
        ['cards', [
          ['vault', 'Files on your computer', 'Every file in the course, sorted into a folder per course and per section.'],
          ['repeat', 'Always up to date', 'New and changed files download by themselves, and files removed from Moodle go too.'],
          ['search', 'Search inside them', 'Find a phrase on slide 14 of last week\'s lecture without opening a single file.'],
          ['open', 'Instant previews', 'Kept files open in PolyKit straight from your disk.'],
        ]],
      ] },
      { id: 'keep', title: 'Keep a course offline', blocks: [
        ['steps', [
          'Open Moodle Hub, go to {ui:Courses} and pick a course.',
          'Press {ui:Keep Offline} in the course header. It shows **Syncing…** while it downloads.',
          'When it is done, the button reads {ui:✓ Kept Offline ▾} and a message tells you how many files are new, updated or removed.',
        ]],
        ['showme', 'course-keep-offline', 'Show me Keep Offline'],
        ['p', 'Click {ui:✓ Kept Offline ▾} again for the **Offline files** menu: {ui:Sync Now}, {ui:Search Course Files…}, {os:**Open in File Explorer**|**Open in Finder**} and {ui:Remove Offline Files}. Point at the button to see how many files you have and how much space they use.'],
        ['open', 'moodle', 'Open Moodle Hub'],
      ] },
      { id: 'search', title: 'Search inside your files', blocks: [
        ['p', 'Open Spotlight with {kbd:nav.spotlight} and start with `files:`, then type what you are looking for. Every word has to appear in the file, and files whose names match come first.'],
        ['p', 'Each result shows the file type, the course, where it is (such as **Slide 14** or **Sheet 2**), a snippet with your words highlighted, and how many matches it found. Pick one to preview it.'],
        ['launch', [['files: ', 'Search inside your course files'], ['materials: ', 'Search file names on Moodle']]],
        ['table', ['File', 'What gets searched'], [
          ['PDF', 'The text of the whole document.'],
          ['PowerPoint (.pptx)', 'Each slide, plus its speaker notes.'],
          ['Excel (.xlsx)', 'Each sheet.'],
          ['Word (.docx), HTML', 'The text of the document.'],
          ['Text and code', '.txt, .md, .csv, .tsv, .json, .xml, .js, .ts, .py, .java, .c, .cpp and .sql files.'],
        ]],
        ['note', 'Older .ppt, .doc and .xls files are downloaded but cannot be searched inside. For a very large file, only the start of its text is searched.'],
      ] },
      { id: 'limits', title: 'What gets downloaded', blocks: [
        ['facts', [['Files per course', 'Up to 120'], ['Largest file', '50 MB'], ['Auto-sync', 'About every 45 minutes'], ['At a time', '2 downloads']]],
        ['p', 'While PolyKit is open and signed in to Moodle, it checks your offline courses a minute and a half after it starts, then about every 45 minutes. A course synced in the last 20 minutes is skipped, so Moodle is not asked twice. Web links are not downloaded, only files.'],
        ['p', 'Downloads go one or two at a time with a short pause in between, to be gentle on the university\'s server.'],
      ] },
      { id: 'storage', title: 'Manage your storage', blocks: [
        ['p', 'In Settings, under **Storage & Data**, the **Offline Course Storage & Spotlight Index** card lists every course you keep, current and past, with its file count, size and last sync. Each row has {ui:Open}, {ui:Sync} and {ui:Delete Files}.'],
        ['list', [
          '{ui:Choose Folder…} moves your offline files to a folder you pick, such as a bigger drive. {ui:Reset Default} moves them back.',
          '{ui:Sync All Now} syncs every kept course right away, even ones synced a few minutes ago.',
          '{ui:Delete Files} and {ui:Remove Offline Files} ask first, then remove that course\'s files and its search entries from your computer.',
        ]],
        ['open', 'settings', 'Open Settings'],
        ['note', 'Signing out of Moodle does not delete your offline files. Remove them here if you want the space back.'],
      ] },
      { id: 'power', title: 'Power tips', blocks: [
        ['list', [
          'Press {kbd:study.fullscreen} anywhere outside a Study deck to open Spotlight straight in `files:` mode.',
          'Add `course:` and a course code to search one course only. {ui:Search Course Files…} in the course menu types that for you.',
          'If `files:` finds nothing and you are signed in, Spotlight offers to look for the words in file names on Moodle instead.',
        ]],
      ] },
    ],
    related: ['moodle-courses', 'spotlight', 'notebook-materials'],
  },
  {
    id: 'assignments',
    group: 'coursework',
    title: 'Assignments',
    kicker: 'Submit from PolyKit',
    icon: 'upload',
    summary: 'Every Moodle assignment in one list, sorted by how soon it is due. Read the brief, stage your files, save a draft to Moodle and submit for grading, all without opening the website.',
    open: { view: 'moodle', label: 'Open Moodle' },
    keywords: ['assignment', 'submit', 'upload', 'draft', 'due', 'deadline', 'pin', 'grading', 'feedback', 'overdue'],
    sections: [
      { id: 'list', title: 'Everything due, in order', blocks: [
        ['p', 'Open Moodle Hub and press {ui:Assignments}, or {key:Alt+2}. Your assignments from every course are grouped for you:'],
        ['table', ['Group', 'What goes in it'], [
          ['**Pinned**', 'Assignments you pinned with ★, whatever their date.'],
          ['**Due within 48h**', 'Not submitted and due in the next two days, or already past due. Shown in red.'],
          ['**This Week**', 'Due within seven days.'],
          ['**Later**', 'Everything else still to do, including items with no due date.'],
          ['**Submitted**', 'Already handed in.'],
        ]],
        ['p', 'Filter by name with {ui:Filter assignments...}, by course, or by status: {ui:All}, {ui:Pinned Only}, {ui:Not Submitted}, {ui:Draft} or {ui:Submitted}.'],
        ['launch', [['assign: ', 'Find an assignment'], ['is:pending ', 'What you have not handed in'], ['is:overdue ', 'What is past due']]],
      ] },
      { id: 'detail', title: 'Read the brief', blocks: [
        ['p', 'Click an assignment to see its status, due date and grade, the brief, and any starter files or rubrics with a {ui:Download} button. Files you already saved on Moodle are listed under **Saved on Moodle**, and your lecturer\'s comments appear under **Instructor Feedback**.'],
        ['table', ['Status', 'Means'], [
          ['**Not Submitted**', 'Nothing handed in yet. In red with the time left when it is due within 48 hours, or **Overdue**.'],
          ['**Draft Saved**', 'Your work is on Moodle as a draft, not yet submitted.'],
          ['**Submitted**', 'Handed in for grading.'],
          ['**Graded**', 'Marked, with the grade shown.'],
          ['**Info Only**', 'This item does not take submissions.'],
        ]],
      ] },
      { id: 'submit', title: 'Hand in your work', blocks: [
        ['steps', [
          'In the **Direct Submission Workspace**, drag files onto the box, or press {ui:Choose Files...}. They are staged on your computer and nothing is sent yet. Press ✕ to unstage one.',
          'If the assignment wants typed text, open **Online Text Response (Optional)** and write it there.',
          'Press {ui:Save Draft to Moodle} to upload what you staged as a draft on Moodle. The status becomes **Draft Saved**.',
          'When you are ready, press {ui:Submit for Grading...}. Read the summary, tick the statement that this is your own work, and press {ui:Submit Assignment}.',
        ]],
        ['p', 'If you staged files without saving a draft, {ui:Submit Assignment} uploads them as a draft first, then submits.'],
        ['warn', 'Staged files and typed text only live in PolyKit until you save a draft. If you quit before then, stage them again.', 'Save a draft early'],
        ['note', 'Submitting can only happen from that confirmation, with the box ticked. AI apps connected through [[ai-mcp|MCP]] can read assignments but cannot save drafts or submit.', 'Nothing submits by accident'],
      ] },
      { id: 'plan', title: 'Plan around it', blocks: [
        ['cards', [
          ['check', '+ Add to Tasks', 'Makes a task with the due date and time. It is high priority if it is due within 48 hours.'],
          ['calendar', '+ Calendar', 'Adds the deadline to Outlook, Google Calendar or an .ics file, whichever you chose in Settings.'],
          ['spark', '☆ Pin', 'Keeps it at the top of the list and on the **Pinned Assignments** strip on Today.'],
          ['bridge', 'Copy AI Prompt', 'Copies a prompt for your AI app that loads the brief and starter files through PolyKit and helps you work through it. You still submit yourself.'],
        ]],
        ['p', 'Want a desktop reminder? Turn on **Moodle Assignment Deadlines** in Settings, under Notifications.'],
      ] },
    ],
    related: ['tasks', 'moodle-courses', 'calendar', 'ai-mcp'],
  },
  {
    id: 'quizzes-grades',
    group: 'coursework',
    title: 'Quizzes, grades and messages',
    kicker: 'The rest of Moodle',
    icon: 'chart',
    summary: 'See every quiz with its open and close times and your attempts, turn past attempts into study cards, check your grades, read announcements and keep up with Moodle messages.',
    open: { view: 'moodle', label: 'Open Moodle' },
    keywords: ['quiz', 'grades', 'forum', 'messages', 'inbox', 'attempts', 'announcements', 'notifications', 'question bank', 'import'],
    sections: [
      { id: 'quizzes', title: 'Quizzes', blocks: [
        ['p', 'Press {ui:Quizzes} in Moodle Hub, or {key:Alt+3}. The left side lists your courses with how many quizzes are open, and the right side shows a card for each quiz. Switch between {ui:All Quizzes}, {ui:Open & Upcoming} and {ui:Closed}.'],
        ['table', ['Pill', 'Means'], [
          ['**Open Now**', 'You can take it on Moodle.'],
          ['**Due in Nh**', 'Open, and it closes within 48 hours.'],
          ['**Opens** and a date', 'Not open yet.'],
          ['**Closed**', 'Past its close time.'],
        ]],
        ['p', 'Each card shows the time limit, when it opens and closes, how many attempts you get and the maximum grade. Press {ui:Attempts} to see each attempt with its state, date and score, and your best grade.'],
        ['p', '{ui:+ Add to Tasks} makes a task due when the quiz closes, and {ui:Calendar} sends the close time to your calendar. You take the quiz itself on Moodle with {ui:Open in Moodle ↗}.'],
        ['launch', [['quiz: ', 'Find a quiz']]],
        ['tip', 'Turn on **Moodle Quizzes Closing Soon** in Settings, under Notifications, for a desktop alert before an open quiz closes. It is off until you turn it on.'],
      ] },
      { id: 'deck', title: 'Turn attempts into study cards', blocks: [
        ['p', 'Your finished attempts are great revision material. PolyKit can copy their questions into a Study Hub deck.'],
        ['steps', [
          'Press {ui:+ Send to Deck} on a quiz card, on one attempt, or on a quiz inside a course.',
          'In **Build Question Bank from Quizzes**, pick the course and press {ui:Load Quizzes & Attempts}.',
          'Tick the attempts you want, or {ui:Select All}.',
          'Choose {ui:Add to Existing Deck} or {ui:Create New Deck}, then press {ui:Import Selected Attempts}.',
        ]],
        ['p', 'PolyKit tells you how many questions it added and skipped, then opens the deck in Study Hub. Leave **Skip duplicates & enrich ungraded questions automatically** ticked to avoid repeats when you import several attempts.'],
        ['note', 'Attempts whose review is turned off on Moodle are skipped. The default deck choice comes from **Quiz Import Behavior** in Settings, under Study.'],
      ] },
      { id: 'grades', title: 'Grades', blocks: [
        ['p', 'Press {ui:Grades}, or {key:Alt+4}. Pick **All Courses** or one course on the left to see each graded item with its grade and percentage. Press {ui:Refresh} for the latest.'],
        ['p', 'The same breakdown sits in each course under {ui:Course Grades}.'],
      ] },
      { id: 'announcements', title: 'Announcements', blocks: [
        ['p', 'Press {ui:Announcements}, or {key:Alt+5}, for the latest posts from your current courses\' announcement forums, each marked with its course colour. It shows up to four recent posts per course, for up to 12 courses.'],
      ] },
      { id: 'inbox', title: 'Inbox', blocks: [
        ['p', 'Press {ui:Inbox}, or {key:Alt+6}. Switch between {ui:Messages} and {ui:Notifications} at the top.'],
        ['list', [
          '**Messages**: your Moodle conversations, shown by people\'s real names, with an unread count. Opening one marks it read. Type in {ui:Send a Moodle message...} and press Enter or {ui:Send}.',
          '**Notifications**: Moodle\'s alerts, with {ui:Open ↗} where an alert links somewhere, and {ui:Mark All Read}.',
          'To message someone new, open their course, go to {ui:Participants} and press {ui:Message}.',
        ]],
        ['warn', 'Pressing Enter in a conversation sends the message to Moodle straight away. There is no confirm step.'],
      ] },
    ],
    related: ['decks', 'moodle-courses', 'today-widgets'],
  },
  ]);
})(typeof window !== 'undefined' ? window : globalThis);

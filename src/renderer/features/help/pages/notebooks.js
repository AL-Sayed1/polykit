// Docs pages: Notebooks. Format: src/shared/helpDocs.js.
(function attachHelpPagesNotebooks(pkRoot) {
  'use strict';
  const Docs = pkRoot.PolyKitHelpDocs || require('../../../../shared/helpDocs.js');

  Docs.addPages([
  {
    id: 'notebooks',
    group: 'notebooks',
    title: 'Notebooks and pages',
    kicker: 'Your notes',
    guide: 'No need to press save. Every page saves itself a second after you stop typing.',
    icon: 'notebook',
    summary: 'Keep a notebook per course and a page per lecture, with the slides beside them. Every page is a plain Markdown file on your computer, saved as you type.',
    open: { view: 'study', section: 'notes', label: 'Open Notebooks' },
    keywords: ['notes', 'notebook', 'page', 'course', 'sidebar', 'tree', 'trash', 'restore', 'focus mode', 'autosave', 'markdown', 'rename', 'move'],
    sections: [
      { id: 'start', title: 'Your first notebook', blocks: [
        ['p', 'Notebooks live in the **Study Hub**, on its {ui:Notebooks} tab. A notebook is a folder, and a page is one note inside it. The simplest setup that works well: one notebook per course, one page per lecture or lab.'],
        ['steps', [
          'Open Study Hub with {kbd:view.study} and choose the {ui:Notebooks} tab.',
          'Choose {ui:Notebook} at the top of the sidebar, type a name like `IT6011 Networks` and press Enter.',
          'Choose {ui:New Page}. An "Untitled" page appears in the selected notebook, with its title ready to type over.',
          'Type the title and press Enter to jump down into the page. Start writing.',
        ]],
        ['showme', 'notebook-new-page', 'Show me where new pages start'],
        ['tip', 'Put the course code in a notebook\'s name, like `IT6011`, and PolyKit links the notebook to that course by itself. You can change it later with {ui:Set Course…} on the notebook\'s menu.', 'Name it after the course'],
        ['open', 'study', 'Open Notebooks', 'notes'],
      ] },
      { id: 'tree', title: 'Find your way around', blocks: [
        ['p', 'The sidebar holds everything. {ui:Today\'s Journal} is pinned on top, then your notebooks, then **Unfiled** for pages that are not in a notebook yet, then **Trash** when something is in it.'],
        ['cards', [
          ['search', 'Filter', 'Type in {ui:Filter notes...} to narrow the tree by page title, notebook name or course code.'],
          ['notebook', 'Notebook hubs', 'Click a notebook to see its pages, a {ui:New page} button, and recent journal lines that mention it.'],
          ['stack', 'Sub-notebooks', 'Notebooks can hold notebooks, eight levels deep. Use {ui:+ New Sub-notebook} on a notebook\'s menu.'],
          ['arrowRight', 'Drag to move', 'Drag a row onto a notebook to put it inside, or between rows to reorder.'],
        ]],
        ['p', 'Hover a row for its **+** (new page, on notebooks) and **⋯** buttons, or right-click it. Pages offer {ui:Copy ID}, {ui:Copy AI Prompt}, {ui:Rename}, {ui:Move to Notebook…}, {ui:Export} and {ui:Move to Trash}. A page that is still unfiled shows {ui:File into notebook…} next to its title.'],
        ['note', 'When you rename a page, its old title is kept as an alias, so links written with the old name still find it.'],
      ] },
      { id: 'saving', title: 'Saving, and Focus Mode', blocks: [
        ['p', 'You never need to save. PolyKit saves one second after you stop typing, and again when you switch notes, leave the tab or click away. {ui:Save} on the ribbon is there for peace of mind.'],
        ['table', ['Next to the breadcrumb', 'What it means'], [
          ['Editing…', 'You have typed since the last save.'],
          ['Saved', 'The page is on disk.'],
          ['Saved · flashcards not updated', 'Your text is safe, but its cards could not be updated this time.'],
          ['Not saved', 'Something went wrong. Your text is still in the editor.'],
        ]],
        ['p', 'If the file changes somewhere else while you are editing, for example when an AI assistant writes to it, a banner offers {ui:Load the other version} or {ui:Keep mine}. Lines that were only added at the end, like a quick capture, are merged without asking.'],
        ['p', '**Focus Mode** starts by itself after a moment of steady typing, or with {ui:Focus} on the ribbon. Both sidebars step aside and the extras around the page fade. Press Esc, move the pointer to the left edge of the window, or choose {ui:Focus} again to come back.'],
      ] },
      { id: 'trash', title: 'Trash, and working with several', blocks: [
        ['p', '{ui:Move to Trash} moves a page or a notebook, with everything inside it, to Trash for 30 days. Its flashcards leave your review queue but keep their history. {ui:Restore} brings it all back, cards included. After 30 days it is deleted when PolyKit starts.'],
        ['warn', 'The **×** in Trash and {ui:Empty Trash} delete for good, along with the cards made from those pages. PolyKit always asks first.'],
        ['steps', [
          '{os:Ctrl-click|Command-click} rows to pick them one by one, or Shift-click to pick a run. {ui:Select} turns plain clicks into picks.',
          'A bar shows how many you picked, with {ui:Move…}, {ui:Export ▾} and {ui:Trash}.',
          'Drag any picked row to move them all. Press Esc or {ui:Done} to stop.',
        ]],
      ] },
      { id: 'files', title: 'Plain files you own', blocks: [
        ['p', 'Every page is a Markdown file in the `notes` folder of PolyKit\'s data folder, laid out the same way as your tree, like `notes/IT6011 Networks/Week 3.md`. Journal days sit in `notes/journals`, and pictures and attached files in `notes/assets`, linked so other Markdown apps can show them too.'],
        ['facts', [['Notes', 'Up to 5,000'], ['Nesting', '8 levels'], ['Page size', 'Up to 2 MB'], ['Trash', '30 days']]],
        ['tip', 'Markdown files you copy into the notes folder yourself are picked up too, so you can bring notes over from another app.'],
      ] },
      { id: 'keys', title: 'Keys for the tree', blocks: [
        ['p', 'With the tree focused, ↑ and ↓ move, → opens a notebook and ← closes it or goes to its parent. Enter or Space opens a page, F2 renames, and {os:Delete|Command+Backspace} moves to Trash. Shift+F10 opens the row menu.'],
        ['keys', [['view.study', 'Open Study Hub'], ['notebook.quickCapture', 'Add a line to today\'s journal']]],
        ['p', 'You can also open any page from [[spotlight|Spotlight]] by typing part of its title. It shows with a **Note** badge.'],
      ] },
    ],
    related: ['notebook-editor', 'journal-links', 'notebook-cards', 'notebook-materials'],
  },
  {
    id: 'notebook-editor',
    group: 'notebooks',
    title: 'The editor',
    kicker: 'Writing in PolyKit',
    icon: 'pen',
    summary: 'Slash commands, headings, tables, code, maths and more. Everything you can type, and the keys that make it quick.',
    open: { view: 'study', section: 'notes', label: 'Open Notebooks' },
    hero: { showcase: 'slash-menu', caption: 'Type / on an empty line and the Insert a block menu opens. Keep typing to filter it, pick a block, and it appears where you were writing.' },
    keywords: ['slash', 'markdown', 'table', 'math', 'katex', 'latex', 'callout', 'editor', 'formatting', 'ribbon', 'picture', 'image', 'arabic', 'rtl', 'fold', 'collapse', 'heading'],
    sections: [
      { id: 'slash', title: 'Type / for anything', blocks: [
        ['p', 'The fastest way to add a block is to type `/` at the start of a line. A menu called **Insert a block** opens; keep typing to filter it, then press Enter or Tab. `/tab` finds Table, `/h2` a heading, `/ca` a callout.'],
        ['table', ['Command', 'What you get'], [
          ['Text, Heading 1 to 6', 'A paragraph or a heading.'],
          ['Bulleted list, Numbered list, Task list', 'Lists. Task list items have tick boxes and can nest.'],
          ['Quote, Code block, Divider', 'A quote, a code block, or a line across the page.'],
          ['Table', 'A 3 by 3 table with a header row.'],
          ['Math block, Inline math', 'A KaTeX formula on its own line, or inside a sentence.'],
          ['Callout', 'A coloured box for notes, tips and warnings.'],
          ['Picture', 'Picks an image file from your computer.'],
          ['Flashcard, Reveal card, Cloze, Question', 'Study cards. See [[notebook-cards]].'],
          ['Embed a page, Send to Page…', 'Show another page inside this one, or move a block. See [[journal-links]].'],
        ]],
        ['p', 'A few other characters open their own menus: `[[` links a page, `@` tags a notebook, and `#` followed by a letter suggests tags.'],
      ] },
      { id: 'ribbon', title: 'The ribbon and the floating bar', blocks: [
        ['p', 'The ribbon above the page works like a word processor: {ui:Text} for styles and B, I, U, S, then {ui:Lists & Align}, {ui:Insert}, {ui:Recall} for cards, {ui:Transfer} and {ui:Study}. A {ui:Table} group appears while you are in a table. When the window is narrow, groups fold into small dropdowns, so nothing is lost.'],
        ['p', 'Select some text and a small bar floats above it with headings, bold, italic, underline, strike, inline code, **{{Cloze}}** and {ui:Link}.'],
        ['keys', [
          ['key:Mod+B', 'Bold'],
          ['key:Mod+I', 'Italic'],
          ['key:Mod+U', 'Underline'],
          ['key:Mod+E', 'Inline code'],
          ['key:Mod+Shift+C', 'Turn the selection into a cloze'],
          ['key:Mod+.', 'Fold or unfold the section you are in'],
          ['key:Mod+Z', 'Undo'],
          ['key:Mod+Shift+Z', 'Redo'],
        ]],
        ['tip', 'You can also type Markdown as you go: `# ` makes a heading, `- ` a bullet, `1. ` a numbered list, `> ` a quote, three backticks a code block and `---` a divider. Web addresses turn into links by themselves.'],
      ] },
      { id: 'blocks', title: 'Tables, callouts, maths and code', blocks: [
        ['cards', [
          ['grid', 'Tables', 'Add or remove rows and columns from the {ui:Table} group. Markdown cannot store column widths, merged cells or several paragraphs in one cell.'],
          ['tip', 'Callouts', 'A quote that starts with `[!tip]`, `[!warning]` or another kind becomes a coloured box.'],
          ['shapes', 'Maths', 'Write `$a^2+b^2$` inside a line, or a block between two `$$` lines. The formula shows when the caret leaves it.'],
          ['tools', 'Code', 'Code blocks and inline code are kept exactly as typed. They never make cards, links or tags.'],
        ]],
        ['table', ['Callout kind', 'Looks like'], [
          ['`note`, `info`, `abstract`, `summary`, `quote`', 'Note'],
          ['`tip`, `hint`, `success`, `example`', 'Tip'],
          ['`important`, `question`', 'Important'],
          ['`warning`, `caution`, `attention`', 'Warning'],
          ['`danger`, `error`, `bug`, `failure`', 'Danger'],
        ]],
        ['note', 'Prices like "$5 and $10" stay plain text. Write `\\$` when you want a dollar sign that is never read as maths.'],
      ] },
      { id: 'pictures', title: 'Pictures and Arabic text', blocks: [
        ['p', 'Paste or drop a PNG, JPEG, GIF or WebP picture straight into a page, up to 10 MB, or use {ui:Image} on the ribbon, which also takes SVG. Select a picture to size it: pick {ui:35%}, {ui:50%}, {ui:75%} or {ui:100%}, or drag its handle.'],
        ['p', 'Each paragraph picks its own direction from its text, so Arabic and English can share a page. {ui:Right to left} in {ui:Lists & Align} forces a block right to left, and PDF export keeps it.'],
      ] },
      { id: 'fold', title: 'Fold long notes', blocks: [
        ['p', 'Every top-level heading with something under it gets a small ▾ button. Click it, or press {key:Mod+.} in that section, to fold everything down to the next heading of the same level.'],
        ['tip', 'Folding only changes what you see. The file stays the same, PDF export prints folded sections open, and PolyKit remembers your folds per note on this computer.'],
      ] },
    ],
    related: ['notebooks', 'notebook-cards', 'journal-links'],
  },
  {
    id: 'notebook-cards',
    group: 'notebooks',
    title: 'Cards from your notes',
    kicker: 'Active recall',
    icon: 'cards',
    summary: 'Write a line as front :: back, or hide a word with {{ }}, and it becomes a flashcard in the notebook\'s deck. Edit the line or the card and the other follows.',
    open: { view: 'study', section: 'notes', label: 'Open Notebooks' },
    hero: { showcase: 'note-to-card', caption: 'A line written as front :: back becomes a flashcard. When the page saves, the card goes into the notebook\'s deck and its pill changes from New to In deck.' },
    keywords: ['cloze', 'flashcard', 'active recall', 'deck', 'reveal', 'question', 'sync', 'practice', 'card'],
    sections: [
      { id: 'why', title: 'Write notes, get flashcards', blocks: [
        ['p', 'The best time to make a flashcard is while you take the note. In PolyKit you do not switch apps for it: write the line a certain way and it becomes a card in Study Hub, ready for [[daily-review|Daily Review]].'],
        ['p', 'The note keeps the words and the deck keeps the review history. Fix a typo in either place and the other one follows, without losing your progress.'],
      ] },
      { id: 'syntax', title: 'Three ways to write a card', blocks: [
        ['table', ['Write', 'You get'], [
          ['`Port 443 :: HTTPS`', 'A flashcard. Put a space on both sides of `::`.'],
          ['`What does DNS do? >> Turns names into addresses`', 'A reveal card. It studies like a flashcard.'],
          ['`TCP uses a {{three-way}} handshake`', 'A cloze. Several blanks on one line make one card with several blanks.'],
        ]],
        ['p', 'One card per line. Card lines work inside bullets, numbered lists, quotes and task items. Headings, table rows, code and the first line of a callout never become cards.'],
        ['tip', 'Select a few words and press {key:Mod+Shift+C}, or choose **{{Cloze}}** in the floating bar, to blank them out in one go. The {ui:Recall} group on the ribbon inserts each kind of card too.', 'Fastest cloze'],
        ['launch', [['+note ', 'Write a journal card from Spotlight']]],
      ] },
      { id: 'badges', title: 'New, then In deck', blocks: [
        ['p', 'A card line gets a small pill at its end. {ui:New} means it becomes a card when the page saves. {ui:In deck} means it is already in Study Hub; point at it to see which deck.'],
        ['p', 'While you type, `::` shows as an arrow and cloze answers are highlighted. The line you are on is left alone until you move off it, so half-typed cards are never made. When cards are made or updated, a message says how many and in which deck.'],
        ['note', 'PolyKit adds a short hidden tag to the end of each card line in the file. That is how it knows which card belongs to which line, even after you move it. You never see it in the editor.'],
      ] },
      { id: 'decks', title: 'Where the cards go', blocks: [
        ['facts', [['A notebook\'s pages', 'Its own deck'], ['Journal lines', 'Journal deck'], ['Unfiled pages', 'Unfiled notes deck'], ['Sub-notebooks', 'Share the top deck']]],
        ['p', 'Each top-level notebook gets a deck named after it, made with its first card and linked to the same course. Rename the notebook and the deck follows. Move a page to another notebook and its cards move with it, unless you moved a card to another deck yourself.'],
        ['p', 'Choose {ui:Practice Deck} on the ribbon to study the notebook\'s cards right away. It reads **Practice** with a count when the open page has cards in the deck.'],
      ] },
      { id: 'edits', title: 'When things change', blocks: [
        ['table', ['You', 'The card'], [
          ['Edit the line', 'Updates, and keeps its history.'],
          ['Delete the line', 'Is put away: it leaves every queue and count. Undo brings it back with its history.'],
          ['Copy the line into another page', 'The copy becomes a new card of its own.'],
          ['Edit the card in Study Hub', 'Rewrites the line in the note. {ui:Open in note} jumps to it.'],
          ['Move the page to Trash', 'Leaves your queues. {ui:Restore} brings it back with its history.'],
        ]],
        ['warn', 'A card\'s type is set by its line in the note, so to turn a flashcard into a cloze, rewrite the line. Deleting a note card in Study Hub removes its history, and the line makes a fresh card on the next save unless you remove it from the note too.'],
      ] },
      { id: 'questions', title: 'Questions inside a note', blocks: [
        ['p', 'Type `???` alone on a line and press Enter, or use {ui:Question} on the ribbon, to make any Study Hub question type, like multiple choice. It goes into the notebook\'s deck and shows in the note as a box with the question only, so the answers never sit in your notes.'],
        ['p', 'Choose {ui:Answer} on the box to try it right there. Rating it {ui:Again}, {ui:Hard}, {ui:Good} or {ui:Easy} is optional and schedules it like a review. See [[question-types]] for every type.'],
      ] },
    ],
    related: ['daily-review', 'decks', 'question-types', 'notebook-editor'],
  },
  {
    id: 'journal-links',
    group: 'notebooks',
    title: 'Journal, links and embeds',
    kicker: 'Connected notes',
    icon: 'link',
    summary: 'Capture into today\'s journal from anywhere, link pages with [[, tag with # and @, embed pages inside each other, and send blocks where they belong.',
    open: { view: 'study', section: 'notes', label: 'Open Notebooks' },
    keywords: ['journal', 'backlinks', 'linked references', 'tags', 'embed', 'capture', 'quick note', 'send to page', 'transclude', 'daily'],
    sections: [
      { id: 'journal', title: 'Today\'s journal', blocks: [
        ['p', 'Not every thought knows where it belongs yet. Today\'s journal is the inbox for those: a page per day, pinned at the top of the sidebar, that Notebooks opens when nothing else is open. Use the day picker to go back to an earlier day.'],
        ['steps', [
          'Jot things down all day without deciding where they go.',
          'Open {ui:File into a notebook} under the journal to see each quick note.',
          'Choose {ui:File…} on one, or {ui:File the whole day…}, and pick a notebook. PolyKit makes a page from it and leaves a link behind in the journal.',
        ]],
      ] },
      { id: 'capture', title: 'Capture from anywhere', blocks: [
        ['p', 'Press {kbd:notebook.quickCapture} anywhere in PolyKit. A {ui:Quick note} sheet opens; type and press Enter to save, or Shift+Enter for a new line. The line lands in today\'s journal with the time in front of it.'],
        ['keys', [['notebook.quickCapture', 'Add a line to today\'s journal']]],
        ['p', 'In [[spotlight|Spotlight]], start with `+note`. Course codes like IT6011 become tags, `@Networks` tags a notebook, and the preview tells you when a line will become a flashcard.'],
        ['launch', [['+note ', 'Write in today\'s journal'], ['tag: ', 'Browse your tags']]],
        ['tip', 'Want it while another app is in front? Turn on {ui:Work from any app} for this shortcut, as shown in [[keyboard-shortcuts|Keyboard shortcuts]]. It is off until you do.'],
      ] },
      { id: 'links', title: 'Links and linked references', blocks: [
        ['p', 'Type `[[` and pick a page to link it. Links, tags and notebooks you mention show as chips under the title; click one to go there. A link to a page that does not exist yet offers {ui:Create page}.'],
        ['p', 'At the bottom of every page, **Linked references** lists the lines in other notes that point to it, newest journal days first. You get backlinks without doing anything.'],
        ['tip', 'Put `[[Algorithms]]` on its own line in the journal and write under it all week. Everything under it shows on the Algorithms page, and {ui:Promote to Page Body} moves it in when you are ready.', 'Collect now, sort later'],
      ] },
      { id: 'tags', title: '@notebooks and #tags', blocks: [
        ['table', ['Write', 'What it does'], [
          ['`@Networks`', 'Tags a notebook. For names with spaces the `@` menu writes `@[[Data Structures]]`. The line shows on the notebook\'s hub under recent journal captures.'],
          ['`#exam`', 'A tag. Use `#[[two words]]` for longer ones. Tags need a letter, so `#1` stays a number.'],
        ]],
        ['p', 'Note tags and deck tags are one set. Click a tag chip to see every note and deck that uses it, or search `tag:` in Spotlight.'],
      ] },
      { id: 'embeds', title: 'Embed and send', blocks: [
        ['p', 'A line holding only `![[Week 3]]`, or `/embed`, shows that whole page inside this one. Choose {ui:Edit} to change it in place; it saves to its own file. {ui:Open} takes you there. Embeds go three pages deep.'],
        ['p', 'To move a paragraph or list item to where it belongs, use the **⋯** button beside it, or type `/send`, and choose {ui:Send to Page…}. Pick a page or make a new one, then choose {ui:Move} or {ui:Copy} and {ui:Send}.'],
        ['note', '{ui:Leave a link behind} is on by default when you move, so you can still find the block from where it was. Any flashcards travel with their lines.'],
      ] },
    ],
    related: ['notebooks', 'spotlight', 'notebook-editor', 'keyboard-shortcuts'],
  },
  {
    id: 'notebook-materials',
    group: 'notebooks',
    title: 'Materials and export',
    kicker: 'Slides and sharing',
    icon: 'export',
    summary: 'Attach lecture slides and files to a page, print a page to PDF, move notebooks between computers as .polynote files, and hand a page to your AI assistant.',
    open: { view: 'study', section: 'notes', label: 'Open Notebooks' },
    keywords: ['attach', 'pdf', 'export', 'import', 'print', 'materials', 'slides', 'polynote', 'bundle', 'share', 'moodle', 'copy id', 'ai prompt'],
    sections: [
      { id: 'attach', title: 'Keep the slides beside your notes', blocks: [
        ['p', 'Choose {ui:Attach} on the ribbon to link files to the open page or journal day. They show as chips under the title, so the lecture slides are one click away while you write.'],
        ['table', ['Choose', 'What happens'], [
          ['{ui:From this computer…}', 'Pick up to 20 files at once: PDF, PPTX, DOCX, or a picture. A copy goes into your notes folder, so moving the original later breaks nothing.'],
          ['{ui:From a Moodle course…}', 'Pick a course, tick files in {ui:Link course files} and choose {ui:Link selected}. Only a link is kept until you open the file.'],
        ]],
        ['p', 'Click a chip to open it. PDFs and pictures open in PolyKit\'s preview; other files open in their own app. **↗** opens a file in its own app and **✕** removes the link. A page holds up to 50 materials.'],
        ['note', 'Moodle files need Moodle connected (see [[moodle-courses]]). The first time you open one it downloads, and after that it opens offline.'],
      ] },
      { id: 'pdf', title: 'Print a page to PDF', blocks: [
        ['p', 'Choose {ui:Export ▾} then {ui:PDF document} to save the open page or journal day as an A4 PDF. It is made on your computer, without going online.'],
        ['list', [
          'Kept: headings, lists, tables, callouts, maths, code, pictures at their size, Arabic text, and embedded pages two levels deep.',
          'Questions print with their options and the answer; cloze answers are underlined.',
          'Folded sections print open, and the hidden card tags are removed.',
          'Left out: attached materials, and pictures that are not in your notes folder.',
        ]],
        ['tip', 'The last line of the PDF says it was made with PolyKit, so classmates you share it with can find the app. Turn it off with {ui:Credit PolyKit in PDFs} in {ui:Settings → General}.'],
      ] },
      { id: 'polynote', title: 'Move notebooks with .polynote', blocks: [
        ['p', 'A `.polynote` file is a whole page or notebook in one file: the pages, their pictures, their materials and the cards made from them. Use it to move notes to a new laptop or to share a notebook with a classmate.'],
        ['steps', [
          'Choose {ui:Export ▾}, then {ui:This page (.polynote)} or {ui:Whole notebook (.polynote)}.',
          'Pick where to save it.',
          'On the other computer, choose {ui:Import} and pick the file, and it lands in the notebook on screen. Double-clicking the file works too, and adds it at the top of your notes.',
        ]],
        ['facts', [['Pages', 'Up to 500'], ['Each file', 'Up to 50 MB'], ['Whole bundle', 'Up to 200 MB'], ['Review history', 'Never included']]],
        ['tip', 'Import never overwrites anything. It always makes new notes, and a name that is taken gets " (2)". The cards come in as new cards, without anyone\'s review history.', 'Safe to import'],
      ] },
      { id: 'ai', title: 'Hand a page to your AI assistant', blocks: [
        ['p', 'With [[ai-mcp|AI Integration]] set up, your assistant can read and write a page when you give it the page ID. {ui:Copy ID} on the ribbon copies it. {ui:Copy AI Prompt}, under the small arrow beside it, copies a ready prompt with the ID, the title, the notebook and the linked materials.'],
        ['note', 'The assistant can make new notebooks and pages, but it can only open an existing page by its ID. It cannot list, search, move or delete your notes. If the page changed since it last read it, its save is refused and it has to read again.'],
      ] },
    ],
    related: ['notebooks', 'offline-vault', 'ai-mcp', 'moodle-courses'],
  },
]);
})(typeof window !== 'undefined' ? window : globalThis);

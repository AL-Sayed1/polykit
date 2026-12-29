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
    keywords: ['notes', 'notebook', 'page', 'course', 'sidebar', 'tree', 'trash', 'restore', 'focus mode', 'spelling', 'dictionary', 'red line', 'autosave', 'markdown', 'rename', 'move'],
    sections: [
      { id: 'start', title: 'Your first notebook', blocks: [
        ['p', 'Notebooks live in the **Study Hub**, on its {ui:Notebooks} tab. A notebook is a folder, and a page is one note inside it. The simplest setup that works well: one notebook per course, one page per lecture or lab.'],
        ['steps', [
          'Open **Study Hub** from the sidebar and choose the {ui:Notebooks} tab.',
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
          ['search', 'Filter', 'Type in {ui:Filter notes or #tags...} to search every notebook and page by title or course code, however deep. Matches show under their notebooks, and the tree goes back as it was when you clear the box. `#exam` finds pages tagged #exam, and `#[[big idea]]` works too.'],
          ['spark', 'Favourites and Recent', 'The star beside a page\'s name keeps it at the top of the sidebar. The last pages you opened are listed under it. Click a heading to fold it away.'],
          ['notebook', 'Notebook hubs', 'Click a notebook to see its notebooks and pages with their first words and when you last edited them, a {ui:New page} button, and recent journal lines that mention it.'],
          ['stack', 'Sub-notebooks', 'Notebooks can hold notebooks. Use {ui:+ New Sub-notebook} on a notebook\'s menu. The arrow beside a notebook opens and closes it in the list, and leaves your page where it is.'],
          ['arrowRight', 'Drag to move', 'Drag a row onto a notebook to put it inside, or between rows to reorder.'],
        ]],
        ['p', 'Hover a row for its **+** (new page, on notebooks) and **⋯** buttons, or right-click it. Pages offer {ui:Copy ID}, {ui:Copy AI Prompt}, {ui:Page History…}, {ui:Rename}, {ui:Move to Notebook…}, {ui:Export} and {ui:Move to Trash}. A page that is still unfiled shows {ui:File into notebook…} next to its title.'],
        ['note', 'When you rename a page, its old title is kept as an alias, so links written with the old name still find it.'],
      ] },
      { id: 'saving', title: 'Saving, and Focus Mode', blocks: [
        ['p', 'You never need to save. PolyKit saves as you type, and a little **Saved** beside the page\'s buttons tells you it is safe. Press {ui:Save} on the ribbon when you want to be able to come back to the page as it is now: it adds a version to the [[notebooks#history|page history]].'],
        ['p', 'If the file changes somewhere else while you are editing, for example when an AI assistant writes to it, a banner offers {ui:Load the other version} or {ui:Keep mine}.'],
        ['p', '**Focus Mode** hides both sidebars and the page\'s header, for reading or writing without distractions. Click {ui:Focus} beside undo and redo. When you need a sidebar, move the pointer to the left edge of the window; click the page and it slides away again. Press Esc or click {ui:Focus} again to leave.'],
        ['p', 'Would you rather have it start by itself? Turn on {ui:Start when I type} under the arrow beside {ui:Focus}.'],
      ] },
      { id: 'spelling', title: 'Spelling', blocks: [
        ['p', 'A red line marks a word PolyKit does not know. Right-click the word to pick a correction, or {ui:Add to Dictionary} for names and terms that are right; a message offers {ui:Undo}. Text written as `code` is not checked.'],
        ['p', 'To turn the red lines off, right-click a marked word and untick {ui:Check Spelling}. Right-click in any text to turn them on again.'],
      ] },
      { id: 'find', title: 'Find and replace in a note', blocks: [
        ['p', 'Press {key:Mod+F}, or click the magnifier beside the page\'s name. Every match lights up as you type; Enter goes to the next one and Shift+Enter to the one before. **Aa** matches capitals and **ab** finds whole words only.'],
        ['p', 'Press {key:Mod+Alt+F} ({os:or Ctrl+H|or the small arrow in the bar}) to replace too, one match at a time or with {ui:All}. Undo takes back all of them in one step. {key:Mod+F} again or Esc closes the bar and selects the match you were on.'],
      ] },
      { id: 'history', title: 'Page history', blocks: [
        ['showcase', 'page-history', 'Open the clock, pick a version to see what is different, and put it back. A message offers {ui:Undo}.'],
        ['p', 'Click the clock beside a page\'s name, or {ui:Page History…} in its **⋯** menu, to see how the page looked before. Journal days have a history too. PolyKit keeps a version about every 10 minutes while you write, always right before an AI assistant or an addon changes the page or a big deletion, and whenever you press {ui:Save}.'],
        ['p', 'Pick a version on the right, or move with the arrow keys. With {ui:Show changes} on, green is what that version has and the page does not, and struck-out red is what you have written since.'],
        ['p', '{ui:Restore this version} puts it back. What you have now becomes a version first, and {ui:Undo} works right away, so nothing is lost by trying.'],
        ['note', 'Versions stay on this computer and in your backups for 90 days, fewer per day as they get older. The ones you saved yourself are not thinned out. Deleting a page for good deletes its history, and {ui:Clear history} does so without touching the page.'],
      ] },
      { id: 'trash', title: 'Trash, and working with several', blocks: [
        ['p', '{ui:Move to Trash} moves a page or a notebook, with everything inside it, to Trash for 30 days. {ui:Restore} brings it all back, flashcards and their progress included.'],
        ['p', 'Need to handle several trashed items at once? Open **Trash**, click {ui:Select} (or {os:Ctrl-click|Command-click} / Shift-click rows) to tick multiple items, then use {ui:Restore} or {ui:Delete} on the Trash toolbar.'],
        ['warn', 'The **×** in Trash, bulk {ui:Delete}, and {ui:Empty} delete for good, along with the cards made from those pages. PolyKit always asks first.'],
        ['steps', [
          '{os:Ctrl-click|Command-click} rows to pick them one by one, or Shift-click to pick a run. {ui:Select} turns plain clicks into picks.',
          'A bar shows how many you picked, with {ui:Move…}, {ui:Export ▾} and {ui:Trash}.',
          'Drag any picked row to move them all. Press Esc or {ui:Done} to stop.',
        ]],
      ] },
      { id: 'files', title: 'Plain files you own', blocks: [
        ['p', 'Every page is a plain Markdown file in PolyKit\'s data folder, laid out the same way as your tree. No lock-in: other Markdown apps can open them too.'],
        ['tip', 'Markdown files you copy into the notes folder yourself are picked up too, so you can bring notes over from another app.'],
      ] },
      { id: 'keys', title: 'Keys for the tree', blocks: [
        ['p', 'With the tree focused, the arrow keys move around, Enter opens a page and F2 renames it.'],
        ['keys', [['notebook.quickCapture', 'Add a line to today\'s journal']]],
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
        ['p', 'The fastest way to add a block is to type `/` at the start of a line. A menu called **Insert a block** opens, grouped by kind, with what you could type instead beside each entry; keep typing to filter it, then press Enter or Tab. `/tab` finds Table, `/h2` a heading, `/ca` a callout.'],
        ['table', ['Command', 'What you get'], [
          ['Text, Heading 1 to 6', 'A paragraph or a heading.'],
          ['Bulleted list, Numbered list, Task list', 'Lists. Task list items have tick boxes and can nest.'],
          ['Quote, Code block, Divider', 'A quote, a code block, or a line across the page.'],
          ['Table', 'A 3 by 3 table with a header row.'],
          ['Math block, Inline math', 'A KaTeX formula on its own line, or inside a sentence.'],
          ['Callout', 'A coloured box for notes, tips and warnings.'],
          ['Picture', 'Picks an image file from your computer.'],
          ['Flashcard, Cloze, Question', 'Study cards. See [[notebook-cards]].'],
          ['Embed a page, Send to Page…', 'Show another page inside this one, or move a block. See [[journal-links]].'],
        ]],
        ['p', 'A few other characters open their own menus: `[[` links a page, `@` tags a notebook, and `#` followed by a letter suggests tags. If no page has the name you typed after `[[`, the menu offers to make it. Links read as plain words: the brackets only show while your caret is inside.'],
      ] },
      { id: 'ribbon', title: 'The ribbon and the floating bar', blocks: [
        ['p', 'The ribbon above the page works like a word processor: {ui:Text} for styles and B, I, U, S, then {ui:Lists & Align}, {ui:Insert}, {ui:Recall} for cards, {ui:Transfer} and {ui:Study}. When the window is narrow, groups fold into small dropdowns, so nothing is lost.'],
        ['p', 'Select some text and a small bar floats above it with headings, bold, italic, underline, strike, inline code, highlight, **{{Cloze}}**, {ui:Link} and {ui:Send to page}. Selecting across multiple lines or list items lets you send them all together.'],
        ['keys', [
          ['key:Mod+B', 'Bold'],
          ['key:Mod+I', 'Italic'],
          ['key:Mod+U', 'Underline'],
          ['key:Mod+E', 'Inline code'],
          ['key:Mod+Shift+H', 'Highlight the selection'],
          ['key:Alt+ArrowUp', 'Move the block or list item up'],
          ['key:Alt+ArrowDown', 'Move it down'],
          ['key:Mod+Shift+C', 'Turn the selection into a cloze'],
          ['key:Mod+.', 'Fold or unfold the section you are in'],
          ['key:Mod+Z', 'Undo'],
          ['key:Mod+Shift+Z', 'Redo'],
        ]],
        ['tip', 'You can also type Markdown as you go: `# ` makes a heading, `- ` a bullet, `1. ` a numbered list, `> ` a quote, three backticks a code block, `==words==` a highlight and `---` a divider. Web addresses turn into links by themselves.'],
      ] },
      { id: 'blocks', title: 'Tables, callouts, maths and code', blocks: [
        ['cards', [
          ['grid', 'Tables', 'Point at a border and press the {ui:+} that appears to add a row or column there. The small handles above and beside a cell delete them. Markdown cannot store column widths, merged cells or several paragraphs in one cell.'],
          ['tip', 'Callouts', 'A quote that starts with `[!note]`, `[!tip]`, `[!warning]` or `[!danger]` becomes a coloured box. Words after it on the same line are its title.'],
          ['shapes', 'Maths', 'Write `$a^2+b^2$` inside a line, or a block between two `$$` lines. The formula shows when the caret leaves it.'],
          ['tools', 'Code', 'Code blocks and inline code are kept exactly as typed. They never make cards, links or tags.'],
        ]],
        ['p', 'Paste Markdown from an AI assistant or another notes app and its headings, lists, tables, code and maths come out as blocks. Press {key:Mod+Shift+V} to paste the text exactly as it is.'],
        ['note', 'Prices like "$5 and $10" stay plain text. Write `\\$` when you want a dollar sign that is never read as maths.'],
      ] },
      { id: 'pictures', title: 'Pictures and Arabic text', blocks: [
        ['p', 'Paste or drop a picture straight into a page, or use {ui:Image} on the ribbon. Select a picture to size it, drag its handle, or choose {ui:Crop}. Choose {ui:Crop} again to change the crop: the whole picture comes back with the frame where you left it. A `.polynote` file you share holds only the cropped part. Dropping a PDF, Word or PowerPoint file attaches it to the page.'],
        ['p', 'Each paragraph picks its own direction from its text, so Arabic and English can share a page. {ui:Right to left} in {ui:Lists & Align} forces a block right to left, and PDF export keeps it.'],
      ] },
      { id: 'fold', title: 'Fold and jump in long notes', blocks: [
        ['p', 'A page with two or more headings shows a row of small lines at its right edge. Point at them to see the headings, and click one to go there.'],
        ['p', 'Every top-level heading with something under it gets a small ▾ button. Click it, or press {key:Mod+.} in that section, to fold everything down to the next heading of the same level.'],
        ['tip', 'Folding only changes what you see. The file stays the same, and PolyKit remembers your folds.'],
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
    hero: { showcase: 'note-to-card', caption: 'A line written as front :: back becomes a flashcard. When the page saves, the card goes into the notebook\'s deck and Practice counts it.' },
    keywords: ['cloze', 'flashcard', 'active recall', 'deck', 'question', 'sync', 'practice', 'card'],
    sections: [
      { id: 'why', title: 'Write notes, get flashcards', blocks: [
        ['p', 'The best time to make a flashcard is while you take the note. In PolyKit you do not switch apps for it: write the line a certain way and it becomes a card in Study Hub, ready for [[daily-review|Daily Review]].'],
        ['p', 'The note keeps the words and the deck keeps the review history. Fix a typo in either place and the other one follows, without losing your progress.'],
      ] },
      { id: 'syntax', title: 'Two ways to write a card', blocks: [
        ['table', ['Write', 'You get'], [
          ['`Port 443 :: HTTPS`', 'A flashcard. Put a space on both sides of `::`. You can type `>>` instead: it means the same and turns into `::`.'],
          ['`TCP uses a {{three-way}} handshake`', 'A cloze. Several blanks on one line make one card with several blanks.'],
        ]],
        ['p', 'One card per line. Card lines work inside bullets, numbered lists, quotes and task items. Headings, table rows, code and the first line of a callout never become cards.'],
        ['tip', 'Select a few words and press {key:Mod+Shift+C}, or choose **{{Cloze}}** in the floating bar, to blank them out in one go. The {ui:Recall} group on the ribbon inserts each kind of card too.', 'Fastest cloze'],
        ['launch', [['+note ', 'Write a journal card from Spotlight']]],
      ] },
      { id: 'saving', title: 'When a line becomes a card', blocks: [
        ['p', 'A card line becomes a card when the page saves, and {ui:Practice} on the ribbon counts the ones on this page. While you type, `::` shows as an arrow and cloze answers are highlighted. The line you are on is left alone until you move off it, so half-typed cards are never made.'],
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
      { id: 'links', title: 'Links, colours and linked references', blocks: [
        ['p', 'Type `[[` and pick a page to link it. In the editor, page links are underlined words, `#tags` are **violet** and `@Notebooks` are **amber**. Click one to go there, or {os:Alt-click|Option-click} it to edit its text. Rest the pointer on a page link to read the start of that page without leaving yours. A link to a page that does not exist yet has a dotted line, and clicking it offers to make the page.'],
        ['p', 'At the bottom of every page, **Linked references** lists the lines in other notes that point to it, newest journal days first. You get backlinks without doing anything.'],
        ['tip', 'Put `[[Algorithms]]` on its own line in the journal and write under it all week. Everything under it shows on the Algorithms page, and {ui:Promote to Page Body} moves it in when you are ready.', 'Collect now, sort later'],
      ] },
      { id: 'tags', title: 'Syntax reference: links, tags and @notebooks', blocks: [
        ['table', ['Syntax', 'Colour', 'What it does'], [
          ['`[[Page Name]]`', 'Underlined words', 'Links directly to another page. Keeps working after a rename because old titles stay as aliases.'],
          ['`![[Page Name]]`', 'Embed card', 'On its own line, shows that whole page inside a clean inline card (raw syntax stays hidden until you place the cursor on that line).'],
          ['`#exam` or `#[[two words]]`', 'Violet pill', 'Tags the note. Needs at least one letter, so `#1` stays a normal number.'],
          ['`@Networks` or `@[[Data Structures]]`', 'Amber pill', 'Mentions a notebook. The line shows up on that notebook\'s hub under recent journal captures.'],
        ]],
        ['p', 'Note tags and Study Hub deck tags share one list. Click any `#tag` pill right inside your note (or its matching chip under the title) to see every note and deck that uses it, or search `tag:` in Spotlight.'],
      ] },
      { id: 'embeds', title: 'Embed and Send to page', blocks: [
        ['p', 'A line holding only `![[Week 3]]`, or `/embed`, renders that whole page inside a clean inline card. Raw syntax hides automatically until you click into that line. Choose {ui:Edit} to change it in place; it saves to its own file. {ui:Open} takes you there.'],
        ['p', 'To move or copy one or more lines to another page, **select the text** and choose {ui:Send to page} from the floating selection bar (or type `/send`). Pick an existing page or type a new title to create one, choose {ui:Move} or {ui:Copy}, and click {ui:Send}.'],
        ['note', '{ui:Leave a link behind} is checked by default when you move. PolyKit replaces the moved block with plain text (`Moved to [[Page Name]]`) so you always remember where those lines went, and later journal captures will not accidentally group under the old heading. Flashcards travel cleanly with their lines.'],
      ] },
      { id: 'workflows', title: 'Getting the most out of connected notes', blocks: [
        ['cards', [
          ['notebook', 'Daily inbox → permanent pages', 'Capture quick thoughts all day with {kbd:notebook.quickCapture} or `+note` and add `@Course`. At the end of the day, select related lines and use {ui:Send to page} with {ui:Leave a link behind} so your journal stays a clean timeline of `Moved to [[Page]]` links.'],
          ['link', 'Topic & exam maps', 'Create a summary page per midterm or topic and link lectures with `[[Week 1]]`, `[[Week 2]]`. Every linked lecture automatically gathers its backlinks in **Linked references**.'],
          ['grid', 'Cross-course #tags', 'Use `#exam`, `#lab`, or `#[[review again]]` on both notes and Study Hub decks. Searching `tag:review again` in Spotlight brings your notes and flashcards together in one view.'],
          ['pen', 'Living embeds', 'Keep key formulas or checklists on one page and drop `![[Formula Sheet]]` into any revision page. Edit it inside the embed and every other page updates immediately.'],
        ]],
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
        ['p', 'Choose {ui:Attach} on the ribbon to link files to the open page or journal day. They sit under the title, so the lecture slides are one click away while you write. With three files or more they share one button, like {ui:5 files}, that opens a list where you can also add more.'],
        ['table', ['Choose', 'What happens'], [
          ['{ui:From this computer…}', 'Pick slides, documents or pictures. A copy goes into your notes folder, so moving the original later breaks nothing.'],
          ['{ui:From a course…}', 'Pick a course, tick files in {ui:Link course files} and choose {ui:Link selected}. Only a link is kept until you open the file.'],
        ]],
        ['p', 'Click a file to open it. PDF, Word, PowerPoint and text files open in the [[document-reader|document reader]] beside your notes, and pictures open in PolyKit\'s preview. Other files open in their own app. You can also drop files onto the page to attach them.'],
        ['note', 'Course files need your course site connected (see [[setup]]). The first time you open one it downloads, and after that it opens offline.'],
      ] },
      { id: 'pdf', title: 'Print a page to PDF', blocks: [
        ['p', 'Choose {ui:Export ▾} then {ui:PDF document} to save the open page or journal day as an A4 PDF. It is made on your computer, without going online.'],
        ['p', 'Your maths, tables, pictures, highlights and Arabic text all come along, and cloze answers are underlined, so it doubles as a revision sheet.'],
        ['tip', 'The last line of the PDF says it was made with PolyKit, so classmates you share it with can find the app. Turn it off with {ui:Credit PolyKit in PDFs} in {ui:Settings → General}.'],
      ] },
      { id: 'polynote', title: 'Move notebooks with .polynote', blocks: [
        ['p', 'A `.polynote` file is a whole page or notebook in one file: the pages, their pictures, their materials with your highlights and comments in them, and the cards made from them. Use it to move notes to a new laptop or to share a notebook with a classmate.'],
        ['steps', [
          'Choose {ui:Export ▾}, then {ui:This page (.polynote)} or {ui:Whole notebook (.polynote)}.',
          'Pick where to save it.',
          'On the other computer, choose {ui:Import} and pick the file, and it lands in the notebook on screen. Double-clicking the file works too, and adds it at the top of your notes.',
        ]],
        ['tip', 'Import never overwrites anything. It always makes new notes, and a name that is taken gets " (2)". The cards come in as new cards, without anyone\'s review history.', 'Safe to import'],
      ] },
      { id: 'ai', title: 'Hand a page to your AI assistant', blocks: [
        ['p', 'With [[ai-mcp|AI Integration]] set up, your assistant can read and write a page when you give it the page ID. {ui:Copy ID} on the ribbon copies it. {ui:Copy AI Prompt}, under the small arrow beside it, copies a ready prompt with the ID, the title, the notebook and the linked materials.'],
        ['note', 'The assistant can make new notebooks and pages, but it can only open an existing page by its ID. It cannot list, search, move or delete your notes.'],
      ] },
    ],
    related: ['document-reader', 'notebooks', 'offline-vault', 'ai-mcp'],
  },
]);
})(typeof window !== 'undefined' ? window : globalThis);

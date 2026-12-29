// Docs page: the PDF reader. Format: src/shared/helpDocs.js; its demos are in features/help/showcase/reader.js.
(function attachHelpPagesReader(pkRoot) {
  'use strict';
  const Docs = pkRoot.PolyKitHelpDocs || require('../../../../shared/helpDocs.js');

  Docs.addPages([
  {
    id: 'document-reader',
    group: 'notebooks',
    title: 'The PDF reader',
    kicker: 'Slides beside your notes',
    icon: 'book',
    hero: { showcase: 'reader-cite', caption: 'Select a sentence in your slides and choose Add to note. It lands in your page with a link, and the link leads back to the exact spot.' },
    summary: 'Open lecture PDFs, Word files and slides beside your notes. Highlight them, write on them, capture figures, make scans searchable, and cite any passage with a link that leads back to the exact spot.',
    open: { view: 'study', section: 'notes', label: 'Open Notebooks' },
    keywords: ['pdf', 'reader', 'highlight', 'annotate', 'cite', 'citation', 'slides', 'powerpoint', 'pptx', 'word', 'docx', 'split view', 'full screen', 'comment', 'figure', 'crop', 'dark pages', 'outline', 'thumbnails', 'ocr', 'scan', 'scanned', 'selectable text', 'sticky note', 'undo', 'export', 'save a copy'],
    sections: [
      { id: 'open', title: 'Open a document', blocks: [
        ['p', 'Attach a file to a page ([[notebook-materials|Materials]]) and click it. It opens beside your notes; drag the line between them to share the space, or choose {ui:Full page} to fill the window. Course files that a course addon opens come up here too. PolyKit remembers the page you stopped at.'],
        ['table', ['File', 'How it opens'], [
          ['PDF', 'As it is.'],
          ['Word, PowerPoint', 'As a PDF made on your computer: by Microsoft Office if you have it, else LibreOffice, else by PolyKit itself, which keeps the text and pictures but simplifies the layout. The first time takes a few seconds.'],
          ['OpenDocument, RTF', 'The same way. Older `.doc` and `.ppt` files and RTF need Office or LibreOffice.'],
          ['Text, Markdown', 'As plain pages.'],
        ]],
      ] },
      { id: 'around', title: 'Find your way around', blocks: [
        ['cards', [
          ['search', 'Find in document', '{key:Mod+F} searches the whole file. Enter goes to the next match, Shift+Enter to the one before, and Esc or {key:Mod+F} again closes it.'],
          ['stack', 'The side list', '{ui:Highlights, contents and pages} shows everything you marked, the document\'s own table of contents, and small pictures of its pages.'],
          ['book', 'Pages', 'Type a number into the page counter in the corner, or use ← and →. After you follow a link inside the document, {ui:Back} returns you.'],
          ['spark', 'Dark pages', 'In the {ui:⋯} menu, for reading at night. Only the screen changes, never the file.'],
        ]],
      ] },
      { id: 'any-file', title: 'Open any file', blocks: [
        ['p', 'A document does not need a page. Search [[spotlight|Spotlight]] for {ui:Open a PDF or Document…}, or click the document\'s name in the reader and choose {ui:Open a file…}, and pick any PDF, Word, PowerPoint or text file up to 50 MB. PolyKit reads its own copy, so your highlights and citations keep working if you move, rename or delete the original.'],
      ] },
      { id: 'highlight', title: 'Highlight, write and capture', blocks: [
        ['showcase', 'reader-marks', 'The highlighter stays on, so every sentence you drag over is marked. A note goes straight onto the page, a box round a figure turns it into a picture, and the side list gathers them all.'],
        ['table', ['Tool', 'What it does'], [
          ['{ui:Select}', 'Select words and nothing is marked yet. A small bar opens: highlight them in one of five colours, comment, copy or cite them.'],
          ['{ui:Highlight}', 'Stays on, so every selection becomes a highlight straight away. The dot beside it is the colour.'],
          ['{ui:Write a note on the page}', 'Click a place on the page and type. Drag the note to move it; double-click it to change the text.'],
          ['{ui:Capture an area as a picture}', 'Drag a box around a diagram. {os:Ctrl|Command} and a drag does it from any tool.'],
        ]],
        ['p', 'Click anything you marked to change its colour, comment on it, copy it or delete it. {ui:Undo} and {ui:Redo} take back any of these while the document is open.'],
        ['keys', [
          ['key:H', 'Highlight the selection, or switch the highlighter on and off'],
          ['key:N', 'Write a note on the page'],
          ['key:Mod+Z', 'Undo, while the document has the focus'],
          ['key:Escape', 'Back to selecting text'],
        ]],
        ['p', 'The file you opened is never changed. To hand in or share your markings, choose {ui:Save a PDF copy with my highlights…} in the {ui:⋯} menu: they become ordinary annotations that other PDF apps show and can edit.'],
        ['p', 'Every highlight is in the side list, in page order, with the notes that cite it. Highlights belong to the document, so it shows the same ones from every note that links it.'],
      ] },
      { id: 'cite', title: 'Cite it in your notes', blocks: [
        ['cards', [
          ['pen', 'Put it in the note', '{ui:Add to note} puts the words, or the picture of an area, on a new line in the open page, with a link like **p. 12**. Double-click a picture to go back to the page it came from.'],
          ['link', 'Only cite it', '{ui:Link only} adds just **p. 12** where your caret is, without repeating the passage. Or copy the link, or the picture, and paste it where you like.'],
          ['cards', 'Flashcards', 'Choose {ui:Make a flashcard} and type the front. The highlighted words are the back, and the card joins the notebook\'s deck. See [[notebook-cards]].'],
        ]],
        ['p', 'Click a citation to open the document at that place, where the highlight blinks once. Rest the pointer on it to read the passage without opening anything.'],
      ] },
      { id: 'scans', title: 'Make a scan selectable', blocks: [
        ['showcase', 'reader-ocr', 'PolyKit notices that a handout is a scan. {ui:Make text selectable} reads its pages, and then you can search it like any other document.'],
        ['p', 'A scanned page is a picture, so its words cannot be selected. PolyKit notices this and offers {ui:Make text selectable}; it is also in the {ui:⋯} menu. It reads the pages (OCR) and lays the text invisibly over them, so you can select, highlight, cite and search it.'],
        ['p', 'Choose the languages the text is in: English, Arabic, French, German or Spanish, up to three. It takes a second or two for each page, and you can keep reading or open something else meanwhile.'],
        ['note', 'Everything happens on your computer, and nothing is uploaded. The pictures and any text the PDF already has stay exactly as they were. Handwriting and blurry photos may come out wrong.'],
      ] },
      { id: 'keep', title: 'What PolyKit keeps', blocks: [
        ['p', 'When you highlight a course file, a copy of that PDF is kept with your notes, so your highlights and citations still work when the course closes. If the course puts up a newer version, the reader says so and lets you choose: {ui:Use it}, or {ui:Keep this one}.'],
        ['note', 'Highlights, comments and kept PDFs are part of [[settings|backups]] and of `.polynote` files, so anyone you send a notebook to can read your comments. Documents you only looked at are forgotten after 30 days.'],
      ] },
    ],
    related: ['notebook-materials', 'notebook-cards', 'offline-vault', 'notebooks'],
  },
]);
})(typeof window !== 'undefined' ? window : globalThis);

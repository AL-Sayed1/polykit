// Docs pages: Coursework (Offline Vault). An LMS addon adds the pages for its own screens.
// Format: src/shared/helpDocs.js.
(function attachHelpPagesCoursework(pkRoot) {
  'use strict';
  const Docs = pkRoot.PolyKitHelpDocs || require('../../../../shared/helpDocs.js');

  Docs.addPages([
  {
    id: 'offline-vault',
    group: 'coursework',
    title: 'Offline Vault and file search',
    kicker: 'Every file, offline',
    guide: 'Keep your courses offline before exam week, and your slides stay searchable anywhere.',
    icon: 'vault',
    summary: 'Keep a course offline and PolyKit downloads its files, keeps them in sync, and reads the words inside your slides, PDFs and sheets so Spotlight can find any line, even with no internet.',
    open: { view: 'settings', label: 'Install a course addon' },
    hero: { showcase: 'vault-search', caption: 'Keep Offline downloads a course two files at a time into a folder per section. Then a files: search finds the words inside your slides, sheets and PDFs, with no internet needed.' },
    keywords: ['vault', 'offline', 'download', 'search', 'pdf', 'pptx', 'slides', 'sync', 'full text', 'storage', 'folder'],
    sections: [
      { id: 'why', title: 'Why keep a course offline', blocks: [
        ['cards', [
          ['vault', 'Files on your computer', 'Every file in the course, sorted into a folder per course and per section.'],
          ['repeat', 'Always up to date', 'New and changed files download by themselves, and files removed from the course site go too.'],
          ['search', 'Search inside them', 'Find a phrase on slide 14 of last week\'s lecture without opening a single file.'],
          ['open', 'Instant previews', 'Kept files open in PolyKit straight from your disk.'],
        ]],
      ] },
      { id: 'keep', title: 'Keep a course offline', blocks: [
        ['steps', [
          'Open your course page in the sidebar (your course addon adds it) and pick a course.',
          'Press {ui:Keep Offline} in the course header. It shows **Syncing…** while it downloads.',
          'When it is done, the button reads {ui:✓ Kept Offline ▾} and a message tells you how many files are new, updated or removed.',
        ]],
        ['showme', 'course-keep-offline', 'Show me Keep Offline'],
        ['p', 'Click {ui:✓ Kept Offline ▾} again for the **Offline files** menu: {ui:Sync Now}, {ui:Search Course Files…}, {os:**Open in File Explorer**|**Open in Finder**} and {ui:Remove Offline Files}. Point at the button to see how many files you have and how much space they use.'],
        ['open', 'settings', 'Install a course addon'],
      ] },
      { id: 'search', title: 'Search inside your files', blocks: [
        ['p', 'Open Spotlight with {kbd:nav.spotlight} and start with `files:`, then type what you are looking for. Every word has to appear in the file, and files whose names match come first.'],
        ['p', 'Each result shows the course, where it is (such as **Slide 14**) and a snippet with your words highlighted. Pick one to preview it.'],
        ['launch', [['files: ', 'Search inside your course files'], ['materials: ', 'Search course file names']]],
        ['p', 'Slides (speaker notes too), PDFs, Word and Excel files and plain text all get searched. Your kept courses also stay up to date by themselves while PolyKit is open.'],
      ] },
      { id: 'storage', title: 'Manage your storage', blocks: [
        ['p', 'In Settings, under **Storage & Data**, the **Offline Course Storage & Spotlight Index** card lists every course you keep, current and past, with its file count, size and last sync. Each row has {ui:Open}, {ui:Sync} and {ui:Delete Files}.'],
        ['list', [
          '{ui:Choose Folder…} moves your offline files to a folder you pick, such as a bigger drive. {ui:Reset Default} moves them back.',
          '{ui:Sync All Now} syncs every kept course right away, even ones synced a few minutes ago.',
          '{ui:Delete Files} and {ui:Remove Offline Files} ask first, then remove that course\'s files and its search entries from your computer.',
        ]],
        ['open', 'settings', 'Open Settings'],
        ['note', 'Signing out of your course site does not delete your offline files. Remove them here if you want the space back.'],
      ] },
      { id: 'power', title: 'Power tips', blocks: [
        ['list', [
          'Press {kbd:study.fullscreen} anywhere outside a Study deck to open Spotlight straight in `files:` mode.',
          'Add `course:` and a course code to search one course only. {ui:Search Course Files…} in the course menu types that for you.',
          'If `files:` finds nothing and you are signed in, Spotlight offers to look for the words in course file names instead.',
        ]],
      ] },
    ],
    related: ['spotlight', 'notebook-materials'],
  },
  ]);
})(typeof window !== 'undefined' ? window : globalThis);

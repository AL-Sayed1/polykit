// Docs pages: Trust (privacy and licenses). Format: src/shared/helpDocs.js.
(function attachHelpPagesTrust(pkRoot) {
  'use strict';
  const Docs = pkRoot.PolyKitHelpDocs || require('../../../../shared/helpDocs.js');

  Docs.addPages([
    {
      id: 'privacy',
      group: 'trust',
      title: 'Privacy and safety',
      kicker: 'Your data stays yours',
      icon: 'shield',
      summary: 'What PolyKit stores, where, how your sign-ins are kept, and what it never does with your accounts and files.',
      keywords: ['privacy', 'security', 'data', 'password', 'encryption', 'token', 'config', 'telemetry', 'analytics', 'data folder', 'clear credentials', 'read-only', 'update', 'updates', 'new version', 'upgrade'],
      sections: [
        {
          id: 'local',
          title: 'It all stays on your computer',
          blocks: [
            ['p', 'PolyKit has no account of its own and no server. There is no analytics or crash reporting in it. Your notes, tasks, decks and settings are files in one folder on your computer, and the app\'s fonts and libraries ship inside it, so it does not load them from the internet.'],
            ['facts', [
              ['PolyKit servers', 'None'],
              ['Analytics', 'None'],
              ['Data folder', '{os:`%APPDATA%\\PolyKit`, or `PolyKit` in your user folder if you installed from the Microsoft Store|`~/Library/Application Support/PolyKit`}'],
            ]],
            ['p', 'PolyKit itself goes online to load what you point it at: calendar feeds you add, web pages you put on Today, and websites you approve for an AI widget. If you have addons, it asks their repositories on GitHub for new versions once a day, and it reads the store’s lists when you open the Addon Store. Nothing about you is sent. Spotlight searches the copies already on your computer. Course addons and others you install go online with your sign-in; see [[addons]].'],
            ['tip', 'Settings shows the exact path under **Local Data & Saved Sign-ins**, at the bottom of **Storage & Data**.'],
          ],
        },
        {
          id: 'sign-ins',
          title: 'How your sign-ins are kept',
          blocks: [
            ['table', ['Sign-in', 'How PolyKit keeps it'], [
              ['Course sign-ins', 'Kept by the course addon that signed you in. Its own Help pages say what it saves.'],
              ['AI bridge token', 'Saved in `config.json` as plain text, not encrypted.'],
              ['Addon passwords', 'Encrypted with {os:Windows\' built-in data protection|the macOS Keychain} through Electron\'s `safeStorage` when an addon saves one as a secret, in `config.json` as an `enc:` value.'],
            ]],
            ['p', 'Addon secrets are encrypted; the AI bridge token is not. PolyKit writes `config.json` with owner-only permissions (`0600`), and the file sits in your own user folder, but anyone who can use your user account, or who gets a copy of the file, can read anything that is not encrypted.'],
            ['warn', 'Signing out in PolyKit removes a sign-in from this computer. It does not cancel a token on the course site\'s side. The AI bridge token is different: {ui:Regenerate Token} on the AI Integration page makes the old one stop working at once.', 'Removing a token'],
            ['note', 'If your system cannot encrypt, an addon secret is saved without encryption. Encryption is normally available on Windows and macOS.'],
          ],
        },
        {
          id: 'portals',
          title: 'Careful with your courses',
          blocks: [
            ['cards', [
              ['puzzle', 'Addons are your choice', 'An addon runs with the same access as PolyKit. Install one only from someone you trust, and remove it any time.'],
              ['book', 'Courses change only on your click', 'Something changes on your course site only when you press the button for it, like posting to a forum or handing in work.'],
              ['check', 'Hand-ins ask first', 'Course addons ask you to confirm before an assignment goes in for grading.'],
              ['repeat', 'Polite downloads', 'At most two course files download at once, with a short pause between them, and fewer if the site asks PolyKit to slow down.'],
            ]],
          ],
        },
        {
          id: 'ai',
          title: 'When you connect an AI assistant',
          blocks: [
            ['list', [
              'The bridge listens only on your own computer (`127.0.0.1`) and answers only requests that carry its token.',
              'No PolyKit assistant tool can submit or save anything on your course site.',
              'An assistant can make new notes and decks, but it can open one you already have only when you give it that item\'s ID with {ui:Copy ID}.',
              'An AI-built Today widget runs in a locked box, and only after you approve exactly what it may read and which websites it may reach.',
              '**Live AI Activity** lists every change and download an assistant made. Reading is not logged.',
            ]],
            ['warn', 'What an assistant reads through the bridge, like your grades or a note, goes to that assistant, and from there to the company that runs it under its own privacy rules.', 'Know where it goes'],
            ['tip', 'The bridge is on when you install PolyKit. Not using an AI assistant? Turn off **Local Bridge** on the AI Integration page.'],
            ['open', 'ide', 'Open AI Integration'],
            ['p', 'More in [[ai-mcp]], [[mcp-tools]] and [[ai-widgets]].'],
          ],
        },
        {
          id: 'sharing',
          title: 'What leaves when you share',
          blocks: [
            ['table', ['Export', 'Holds', 'Leaves out'], [
              ['`.polynote` (a page or notebook)', 'Page text, pictures, linked materials and the cards behind it', 'Review history, tokens, settings and the paths on your computer'],
              ['Deck `.polydeck`', 'Cards and their pictures', 'Review history'],
              ['`.polysched` (Compare Friend)', 'Your course times and rooms', 'Your student ID, grades and attendance'],
            ]],
          ],
        },
        {
          id: 'updates',
          title: 'Updates',
          blocks: [
            ['p', 'PolyKit looks for a new version on its GitHub releases page a little after it opens and every 6 hours. It only asks GitHub for the list of releases; nothing about you or your data is sent. Test versions (pre-releases) are never offered.'],
            ['table', ['On', 'What happens'], [
              ['Microsoft Store', 'The Store installs new versions by itself. PolyKit does not check for them.'],
              ['Windows installer', 'PolyKit downloads the new installer, checks it against the checksum GitHub publishes, and shows {ui:Restart to Update}. Setup then reinstalls into the same folder and keeps your data.'],
              ['Linux AppImage', 'The new AppImage is downloaded and checked the same way, and replaces the old one when you restart.'],
              ['macOS', 'The new app is downloaded and checked the same way. When you press {ui:Restart to Update}, macOS checks that it is signed like the PolyKit you have, swaps it in and opens it again. PolyKit has to be in **Applications**, not running from its DMG.'],
              ['Linux .tar.gz', 'PolyKit tells you a new version is out and links to it.'],
            ]],
            ['p', 'If your computer cannot install an update itself, {ui:Download} opens the new version. On a Mac, choose {ui:Quit PolyKit Completely} in the PolyKit menu, then drag the new app over the old one.'],
            ['p', 'Before an update is installed, PolyKit saves your settings, tasks, decks, review history, notebooks and Today in `backups/updates` inside its data folder, without sign-ins. It keeps the newest two. {ui:Import…} under **Storage & Data** opens one.'],
            ['p', 'Turn the checks off, or check now, under **General** in Settings with {ui:Check Automatically} and {ui:Check for Updates}.'],
            ['open', 'settings', 'Open Settings'],
          ],
        },
        {
          id: 'clear',
          title: 'Clear your sign-ins',
          blocks: [
            ['steps', [
              'Open Settings. {ui:Sign Out} is on each card in **Accounts**.',
              'To remove everything at once, choose {ui:Clear All Credentials} in **Storage & Data**.',
              'Confirm when PolyKit asks. Your notes, tasks and Study Hub decks are kept.',
            ]],
            ['p', 'What signing out removes is up to the addon that kept it. {ui:Clear All Credentials} also replaces the AI bridge token, so copy the config into your assistant again afterwards.'],
            ['open', 'settings', 'Open Settings'],
          ],
        },
      ],
      related: ['setup', 'ai-mcp', 'mcp-tools', 'ai-widgets', 'licenses'],
    },
    {
      id: 'licenses',
      group: 'trust',
      title: 'Licenses',
      kicker: 'Free and open source',
      icon: 'scroll',
      summary: 'PolyKit is free software under the GNU GPL version 3, built on open-source parts that all ship inside the app and run offline.',
      keywords: ['license', 'gpl', 'open source', 'mit', 'apache', 'credits', 'vendor'],
      sections: [
        {
          id: 'polykit',
          title: 'PolyKit\'s license',
          blocks: [
            ['p', 'PolyKit is licensed under **{fact:license}**. You are free to use it, study how it works, share it and change it. If you share a changed version, it has to stay under the same license, with its source code available.'],
          ],
        },
        {
          id: 'inside',
          title: 'What is inside',
          blocks: [
            ['table', ['Part', 'Used for', 'License'], [
              ['Tiptap and ProseMirror', 'The PolyNotebooks editor', 'MIT'],
              ['Floating UI, linkifyjs, orderedmap, rope-sequence, w3c-keyname', 'Editor popups, links and internals', 'MIT'],
              ['markdown-it, linkify-it, mdurl, uc.micro, punycode.js', 'Reading Markdown and links', 'MIT'],
              ['entities', 'HTML entities', 'BSD-2-Clause'],
              ['KaTeX', 'Maths and its fonts', 'MIT'],
              ['pdf.js', 'Showing PDFs', 'Apache-2.0'],
              ['Tesseract and its language models', 'Reading text in scans', 'Apache-2.0'],
              ['pdf-lib', 'Saving PDF copies with your markings', 'MIT'],
              ['Fonts bundled with pdf.js', 'Fallback fonts for PDFs', 'BSD-style, and Liberation Sans under GPL-2.0 with the font exception'],
              ['Newsreader, Plus Jakarta Sans, JetBrains Mono, Alexandria', 'The app\'s fonts', 'SIL OFL 1.1'],
              ['ts-fsrs', 'Spaced-repetition scheduling', 'MIT'],
              ['MCP SDK', 'The AI bridge', 'MIT'],
              ['cheerio', 'Reading web pages', 'MIT'],
              ['zod', 'Checking data', 'MIT'],
              ['Electron', 'The desktop shell', 'MIT'],
            ]],
            ['note', 'Each bundled library keeps a VENDOR.md and its license text next to it in the app\'s files, with its exact version and where it came from.'],
          ],
        },
      ],
      related: ['privacy', 'welcome'],
    },
  ]);
})(typeof window !== 'undefined' ? window : globalThis);

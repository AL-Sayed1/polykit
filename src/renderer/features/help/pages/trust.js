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
              ['Data folder', '{os:`%APPDATA%\\PolyKit`|`~/Library/Application Support/PolyKit`}'],
            ]],
            ['table', ['What', 'Where, inside the data folder'], [
              ['Settings and sign-ins', '`config.json`'],
              ['PolyNotebooks', 'Plain Markdown files in `notes`'],
              ['Offline course files', '`offline_vault`, unless you chose another folder in **Storage & Data**'],
              ['Downloads', '`downloads`'],
              ['What AI assistants changed', '`mcp_activity.json`'],
            ]],
            ['p', 'PolyKit goes online to reach your Moodle with your sign-in, and to load what you point it at: calendar feeds you add, web pages you put on Today, and websites you approve for an AI widget. Spotlight searches the copies already on your computer. Addons you install can go online too; see [[addons]].'],
            ['tip', 'Settings shows the exact path under **Local Data & Saved Sign-ins**, at the bottom of **Storage & Data**.'],
          ],
        },
        {
          id: 'sign-ins',
          title: 'How your sign-ins are kept',
          blocks: [
            ['table', ['Sign-in', 'How PolyKit keeps it'], [
              ['Moodle password', 'Never saved. PolyKit sends it once to Moodle in exchange for a Moodle Mobile token.'],
              ['Moodle token', 'Saved in `config.json` as plain text, not encrypted.'],
              ['AI bridge token', 'Saved in `config.json` as plain text, not encrypted.'],
              ['Addon passwords', 'Encrypted with {os:Windows\' built-in data protection|the macOS Keychain} through Electron\'s `safeStorage` when an addon saves one as a secret, in `config.json` as an `enc:` value.'],
            ]],
            ['p', 'Only addon secrets are encrypted. PolyKit writes `config.json` with owner-only permissions (`0600`), and the file sits in your own user folder, but anyone who can use your user account, or who gets a copy of the file, can read the two tokens.'],
            ['warn', 'Clearing your Moodle sign-in in PolyKit removes the token from this computer. It does not cancel the token on Moodle\'s side. The AI bridge token is different: {ui:Regenerate Token} on the AI Integration page makes the old one stop working at once.', 'Removing a token'],
            ['note', 'If your system cannot encrypt, an addon secret is saved without encryption. Encryption is normally available on Windows and macOS.'],
          ],
        },
        {
          id: 'portals',
          title: 'Careful with Moodle',
          blocks: [
            ['cards', [
              ['puzzle', 'Addons are your choice', 'An addon runs with the same access as PolyKit. Install one only from someone you trust, and remove it in Settings any time.'],
              ['book', 'Moodle changes only on your click', 'PolyKit changes something on Moodle only when you press the button for it in the app, like posting to a forum or handing in work.'],
              ['check', 'Hand-ins ask first', 'Before an assignment goes in for grading, the **Submit for Grading?** window asks you to tick that it is your own work. {ui:Submit Assignment} stays off until you do.'],
              ['repeat', 'Polite downloads', 'At most two Moodle files download at once, with a short pause between them, and fewer if Moodle asks PolyKit to slow down.'],
            ]],
          ],
        },
        {
          id: 'ai',
          title: 'When you connect an AI assistant',
          blocks: [
            ['list', [
              'The bridge listens only on your own computer (`127.0.0.1`) and answers only requests that carry its token.',
              'Moodle is read-only to assistants. No assistant tool can submit or save anything on Moodle.',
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
              ['Windows', 'PolyKit downloads the new installer, checks it against the checksum GitHub publishes, and shows {ui:Restart to Update}. Setup then reinstalls into the same folder and keeps your data.'],
              ['Linux AppImage', 'The new AppImage is downloaded and checked the same way, and replaces the old one when you restart.'],
              ['macOS and Linux .tar.gz', 'PolyKit tells you a new version is out and links to it. Install the new DMG over the old app, as you did the first time. With the menu bar item on, quit PolyKit with **Quit** in its menu bar menu first.'],
            ]],
            ['p', 'Turn the checks off, or check now, under **General** in Settings with {ui:Check Automatically} and {ui:Check for Updates}.'],
            ['open', 'settings', 'Open Settings'],
          ],
        },
        {
          id: 'clear',
          title: 'Clear your sign-ins',
          blocks: [
            ['steps', [
              'Open Settings. {ui:Clear Moodle} is on the Moodle card in **Accounts**, and an addon\'s sign-in has its own clear button in its settings.',
              'To remove everything at once, choose {ui:Clear All Credentials} in **Storage & Data**.',
              'Confirm when PolyKit asks. Your notes, tasks and Study Hub decks are kept.',
            ]],
            ['p', 'Clearing Moodle removes the Moodle data PolyKit kept. {ui:Clear All Credentials} also replaces the AI bridge token, so copy the config into your assistant again afterwards.'],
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
            ['p', 'PolyKit is licensed under **GPL-3.0-only**. You are free to use it, study how it works, share it and change it. If you share a changed version, it has to stay under the same license, with its source code available.'],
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
              ['pdf.js', 'PDF preview', 'Apache-2.0'],
              ['Fonts bundled with pdf.js', 'Fallback fonts for PDFs', 'BSD-style, and Liberation Sans under GPL-2.0 with the font exception'],
              ['Newsreader, Plus Jakarta Sans, JetBrains Mono, Alexandria', 'The app\'s fonts', 'SIL OFL 1.1'],
              ['ts-fsrs', 'Spaced-repetition scheduling', 'MIT'],
              ['MCP SDK', 'The AI bridge', 'MIT'],
              ['cheerio', 'Reading portal pages', 'MIT'],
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

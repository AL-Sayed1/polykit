// Docs pages: Addons (for everyone) and the developer guide for building them. Format: src/shared/helpDocs.js.
// Generated content is plain data: edit it here. The API they describe lives in src/main/addonHost.js (main
// process), src/renderer/core/addons.js (window) and src/services/addonPackage.js (the .pkaddon format).
(function attachHelpPagesAddons(pkRoot) {
  'use strict';
  const Docs = pkRoot.PolyKitHelpDocs || require('../../../../shared/helpDocs.js');

  Docs.addPages([
    {
      "id": "addons",
      "group": "addons",
      "title": "Addons",
      "kicker": "Add features for your campus",
      "icon": "puzzle",
      "guide": "Open the Addon Store, press Get, and it is there. Most addons need no restart.",
      "summary": "Addons add features to PolyKit, such as a sign-in for your campus portal, extra pages, themes, question types or AI tools. Install them from the Addon Store.",
      "open": {
        "view": "addons",
        "label": "Open Addon Store"
      },
      "keywords": [
        "addon",
        "addons",
        "store",
        "repository",
        "extension",
        "plugin",
        "pkaddon",
        "install",
        "remove",
        "update",
        "campus",
        "safe mode",
        "university"
      ],
      "sections": [
        {
          "id": "official",
          "title": "The Addon Store",
          "blocks": [
            [
              "p",
              "Press {ui:Addons} at the bottom of the sidebar, or type an addon's name in search. A dot on the button means addon updates wait, and an exclamation mark means an addon needs your attention."
            ],
            [
              "official"
            ],
            [
              "p",
              "**Discover** shows the addons by what they are for. {ui:Filter} narrows them to a category, a repository or tags, and the search box looks through names, descriptions and tags. An addon’s own page has pictures, what is new and what the addon can do."
            ],
            [
              "p",
              "Press {ui:Get}, and the addon installs and starts right away. PolyKit says so in the few cases where one needs a restart."
            ]
          ]
        },
        {
          "id": "what",
          "title": "What an addon can add",
          "blocks": [
            [
              "p",
              "PolyKit is an LMS-agnostic workspace out of the box. Install an LMS addon (such as the official Moodle addon) or a campus addon to connect courses, assignments, grades and quizzes."
            ],
            [
              "cards",
              [
                [
                  "key",
                  "Sign-ins",
                  "A single sign-on page, or a sign-in to your LMS or a student portal."
                ],
                [
                  "grid",
                  "Pages and cards",
                  "New workspaces in the sidebar, cards on Today, sheets and settings."
                ],
                [
                  "calendar",
                  "Your timetable",
                  "Fill in your class timetable, attendance or grades from a campus system."
                ],
                [
                  "bridge",
                  "AI tools",
                  "Extra MCP tools for your AI assistant, next to PolyKit's own."
                ]
              ]
            ],
            [
              "p",
              "Pages that installed addons bring are listed under **Addons** in this Help, right above this guide's developer pages."
            ]
          ]
        },
        {
          "id": "repositories",
          "title": "Addons from other people",
          "blocks": [
            [
              "p",
              "Anyone can make addons and share them from a repository. Add it once, and its addons show up in the store beside the official ones."
            ],
            [
              "steps",
              [
                "In the store, open **Repositories** and press {ui:Add Repository}.",
                "Paste the link of the GitHub repository, the way it looks in your browser. PolyKit shows what is in it before you add it.",
                "Press {ui:Add Repository}. Nothing is installed yet: pick the addons you want with {ui:Get}."
              ]
            ],
            [
              "warn",
              "An addon runs with the same access as PolyKit itself: it can read your course data and the files PolyKit keeps, and reach the internet. PolyKit does not check addons from other people. Only get ones you trust.",
              "Trust first"
            ],
            [
              "p",
              "Removing a repository asks what to do with the addons you have from it. The ones you keep go on working, but get no more updates."
            ]
          ]
        },
        {
          "id": "install",
          "title": "Install an addon from a file",
          "blocks": [
            [
              "p",
              "Got a `.pkaddon` file? Double-click it, or press {ui:Install Addon File…} in Settings → **Addons**. PolyKit shows what the addon is and what it can reach, and asks first."
            ]
          ]
        },
        {
          "id": "update",
          "title": "Update your addons",
          "blocks": [
            [
              "p",
              "PolyKit looks for new versions once a day while it is open. Official addons update by themselves, and the new version starts the next time you open PolyKit. Addons from other repositories wait for you under **Updates**."
            ],
            [
              "steps",
              [
                "A dot on {ui:Addons} at the bottom of the sidebar says when updates wait. Press it to see them.",
                "Read what is new, then press {ui:Update} on one, or {ui:Update All}."
              ]
            ],
            [
              "p",
              "You choose this per repository: the switch {ui:Update its addons by themselves} is under **Repositories**, for the official ones too."
            ],
            [
              "p",
              "An update keeps the addon’s settings and sign-ins. If one can do something the version you have could not, PolyKit shows what is new and asks first. An addon is only ever updated by the repository it came from. When its maker moves it to another of their repositories that you have, or to the official ones, its updates come from there and everything it saved stays."
            ]
          ]
        },
        {
          "id": "remove",
          "title": "Switch off or remove an addon",
          "blocks": [
            [
              "p",
              "Both are under **Installed** in the store. The switch turns an addon off and keeps everything it saved. {ui:Remove…}, in the menu beside it, takes the addon away."
            ],
            [
              "p",
              "Removing an addon deletes its files and everything it saved: its settings and passwords, its data folder, its own storage and its shared sections. Getting it again later starts fresh. What you made in PolyKit with it, such as cards and notes, stays."
            ]
          ]
        },
        {
          "id": "trouble",
          "title": "When an addon has a problem",
          "blocks": [
            [
              "table",
              [
                "You see",
                "What it means"
              ],
              [
                [
                  "**Restart**",
                  "This addon can only change when PolyKit starts. Press it now, or let it happen the next time you open PolyKit."
                ],
                [
                  "**Needs PolyKit 4.4.0 or newer**",
                  "The addon was made for a newer PolyKit. Update PolyKit first."
                ],
                [
                  "**Could not start**",
                  "The addon’s code failed. The message after it says why. Send it to the addon’s maker."
                ],
                [
                  "**Not reached since…**",
                  "Its repository has not answered for a week. The addons you have from it keep working."
                ],
                [
                  "**Belongs to someone else now**",
                  "The repository changed hands on GitHub. Its updates are paused until you say that you trust the new owner."
                ],
                [
                  "**Addons are off for now**",
                  "PolyKit was started with addons switched off. A normal restart turns them back on."
                ]
              ]
            ],
            [
              "p",
              "If an addon is causing trouble, choose {ui:Restart with Addons Off} under **About** in Settings, then switch it off or remove it."
            ],
            [
              "p",
              "If PolyKit will not open far enough for that, set the environment variable `POLYKIT_ADDONS` to `off` before starting it, for example from a terminal:"
            ],
            [
              "code",
              "Terminal",
              "POLYKIT_ADDONS=off polykit"
            ],
            [
              "p",
              "On Windows use `set POLYKIT_ADDONS=off` in Command Prompt, then start PolyKit from the same window."
            ]
          ]
        },
        {
          "id": "build",
          "title": "Build your own",
          "blocks": [
            [
              "p",
              "Addons are plain JavaScript and CSS, packed into one file. If you can build a small web page, you can build an addon. Start with [[addon-guide|Build an addon]]."
            ]
          ]
        }
      ],
      "related": [
        "addon-guide",
        "setup",
        "privacy"
      ]
    },
    {
      "id": "addon-guide",
      "group": "developers",
      "title": "Build an addon",
      "kicker": "Developer guide · start here",
      "icon": "tools",
      "guide": "No coding needed: describe it to your AI. Or start with the hello example.",
      "summary": "How PolyKit addons work, the files that make one, and a complete first addon you can pack, install and change in a few minutes.",
      "keywords": [
        "developer",
        "build",
        "create",
        "make",
        "addon",
        "extension",
        "plugin",
        "api",
        "pkaddon",
        "manifest",
        "hello world",
        "tutorial",
        "sdk"
      ],
      "sections": [
        {
          "id": "ai",
          "title": "Build it with AI",
          "blocks": [
            [
              "aiskill"
            ],
            [
              "p",
              "You don't need to know how to code. Install the skill, tell your AI what you want PolyKit to do, and it builds the addon, tests it and gives you a `.pkaddon` file to install in Settings → **Addons**."
            ],
            [
              "p",
              "The skill is downloaded from GitHub and matches your PolyKit version. Run one of these in a terminal, start a new session, then say what you want to build. Run it again after you update PolyKit."
            ],
            [
              "code",
              "Claude Code",
              "claude plugin marketplace remove polykit\nclaude plugin install polykit-addon --marketplace {fact:repoSlug}#v{version}"
            ],
            [
              "code",
              "Codex, Cursor, GitHub Copilot, Antigravity and others",
              "npx skills add {fact:repoSlug}#v{version} --skill polykit-addon -g"
            ],
            [
              "note",
              "The first line removes an older version of the skill; on a first install it only says it was not found. Claude Code older than 2.1.292 has no `--marketplace` option: run `claude plugin marketplace add {fact:repoSlug}#v{version}`, then `claude plugin install polykit-addon@polykit`. `npx skills` is a separate open-source installer that needs Node.js."
            ]
          ]
        },
        {
          "id": "how",
          "title": "How addons work",
          "blocks": [
            [
              "p",
              "An addon is a folder with an `addon.json` manifest and the files it names, packed into a single `.pkaddon` file. PolyKit runs up to three parts of it, and each part is optional:"
            ],
            [
              "table",
              [
                "Part",
                "Manifest field",
                "Runs in",
                "Use it for"
              ],
              [
                [
                  "Main module",
                  "`main`",
                  "The main process (Node.js), once at start-up",
                  "Network calls, sign-ins, saving data, secrets, timers, native windows"
                ],
                [
                  "App scripts and styles",
                  "`renderer.scripts`, `renderer.styles`",
                  "The PolyKit window, after the core features",
                  "Pages, Today cards, settings, Spotlight results, help pages, branding"
                ],
                [
                  "MCP module",
                  "`mcp`",
                  "PolyKit's MCP server",
                  "Tools for AI assistants"
                ]
              ]
            ],
            [
              "p",
              "The two sides talk through named actions: the main module registers a handler with `api.ipc.handle(name, fn)`, and app scripts call it with `api.invoke(name, …args)`. The main module can push events back with `api.emit(name, payload)`, which app scripts receive with `api.on(name, fn)`."
            ],
            [
              "facts",
              [
                [
                  "Install",
                  "Settings → Addons"
                ],
                [
                  "Takes effect",
                  "Right away"
                ],
                [
                  "File",
                  "One .pkaddon"
                ],
                [
                  "Language",
                  "JavaScript"
                ]
              ]
            ]
          ]
        },
        {
          "id": "lifecycle",
          "title": "What happens when PolyKit starts",
          "blocks": [
            [
              "steps",
              [
                "Updates that were downloaded in the background are put in place: each `.pkaddon` file is checked again and unpacked into the addons folder.",
                "Each addon's `addon.json` is read and checked. An addon that needs a newer PolyKit is marked and skipped.",
                "Main modules are loaded in alphabetical order of their id, and `activate(api)` is awaited for each.",
                "The window opens. Core features start, then each addon's styles and scripts load in manifest order, and the function the scripts passed to `PolyKitAddons.register` runs.",
                "The Today board is drawn, and the first sync runs. Your sync hooks run with it, and again every hour and on {ui:Sync All}."
              ]
            ],
            [
              "note",
              "**While PolyKit is open.** Getting an addon runs the same steps for it alone. Updating, switching off or removing one calls your `deactivate()`, takes back everything you added through `api`, and loads the new version if there is one. Your app scripts cannot be taken out of a page, so PolyKit loads its page again and returns to where the person was. A main module without `deactivate` cannot say that it has stopped, so its changes wait for the next start: export one, even when it is empty."
            ]
          ]
        },
        {
          "id": "hello",
          "title": "Your first addon",
          "blocks": [
            [
              "p",
              "This addon adds a page to the sidebar with a button that asks the main process for a greeting. Make a folder called `hello-addon` with these three files."
            ],
            [
              "code",
              "addon.json",
              "{\n  \"id\": \"hello-addon\",\n  \"name\": \"Hello Addon\",\n  \"version\": \"1.0.0\",\n  \"description\": \"Says hello from both sides of PolyKit.\",\n  \"author\": \"Your Name\",\n  \"polykit\": \">={version}\",\n  \"main\": \"main.js\",\n  \"renderer\": {\n    \"scripts\": [\"app.js\"]\n  }\n}"
            ],
            [
              "code",
              "main.js",
              "// Runs in PolyKit's main process.\nexports.activate = async (api) => {\n  api.ipc.handle('greet', async (name) => {\n    api.log.info('greeting', name);\n    return { success: true, text: `Hello, ${name || 'student'}!` };\n  });\n};\n\nexports.deactivate = async () => {\n  // Optional: close connections or timers when PolyKit quits.\n};"
            ],
            [
              "code",
              "app.js",
              "// Runs in the PolyKit window.\nPolyKitAddons.register('hello-addon', async (api) => {\n  const page = api.views.add({\n    id: 'hello',\n    title: 'Hello',\n    html: `\n      <div class=\"section-heading\"><span>Hello</span></div>\n      <div class=\"card\">\n        <input id=\"hello-name\" class=\"input\" placeholder=\"Your name\" />\n        <button id=\"hello-go\" class=\"btn btn-primary btn-sm\">Say hello</button>\n      </div>`,\n  });\n\n  page.querySelector('#hello-go').addEventListener('click', async () => {\n    const res = await api.invoke('greet', page.querySelector('#hello-name').value);\n    api.toast(res.text);\n  });\n});"
            ],
            [
              "p",
              "Check and pack it with `pkaddon`, then install the file from Settings → **Addons**. **Hello** appears in the sidebar, after PolyKit's own pages."
            ],
            [
              "code",
              "Terminal",
              "node pkaddon.js check hello-addon\nnode pkaddon.js pack hello-addon"
            ],
            [
              "tip",
              "`pkaddon.js` comes with the addon skill, in its `scripts` folder. It is also in PolyKit's source under `ai-skill/skills/polykit-addon/scripts/`. It runs the same checks PolyKit runs on install, and `node pkaddon.js help` lists the rest: `new`, `test`, `dev`, `mock-moodle` and more.",
              "The pkaddon tool"
            ]
          ]
        },
        {
          "id": "loop",
          "title": "A faster way to work",
          "blocks": [
            [
              "p",
              "Run `pkaddon dev` in your addon folder. PolyKit loads the addon straight from that folder, and every time you save a file that passes `pkaddon check`, it reloads the window (app scripts and styles) or restarts (everything else). The first time, PolyKit asks before it loads the folder."
            ],
            [
              "code",
              "Terminal",
              "node pkaddon.js dev          # load this folder and watch it\nnode pkaddon.js test         # run every page, card and tool without PolyKit\nnode pkaddon.js dev --stop   # back to the installed version"
            ],
            [
              "tip",
              "Open the developer tools with {key:Mod+Shift+I} to see `console` output and errors from your app scripts. Main module output from `api.log` goes to PolyKit's log file."
            ]
          ]
        },
        {
          "id": "next",
          "title": "Where to go next",
          "blocks": [
            [
              "list",
              [
                "[[addon-manifest]]: every field of `addon.json`, the file format and its limits.",
                "[[addon-main-api]]: what your main module can do, from secrets to the timetable.",
                "[[addon-app-api]]: pages, Today cards, settings, Spotlight, sync and branding.",
                "[[addon-login]]: add a custom sign-in method (such as single sign-on) through an LMS addon's login capability.",
                "[[addon-mcp]]: AI tools, data shapes, and the safety rules every addon should follow.",
            "[[addon-content]]: read and change notes, decks, cards and tasks, follow changes, and check what is saved.",
            "[[addon-fit]]: shortcuts, settings, themes, help pages and question types that feel built in.",
            "[[addon-places]]: Coursework Hub tabs, Study surfaces, Calendar layers, task buttons and Today cards.",
            "[[addon-lms-data]]: generic LMS hooks (`fileSources`, `coursework`, `accounts`, `notifier`, `capabilities`, `study.addImportSource`).",
            "[[addon-windows]]: the desktop Kip and the Kip panel."
              ]
            ]
          ]
        }
      ],
      "related": [
        "addon-manifest",
        "addon-main-api",
        "addon-app-api",
        "addon-login",
        "addon-mcp",
        "addons"
      ]
    },
    {
      "id": "addon-manifest",
      "group": "developers",
      "title": "Manifest and packaging",
      "kicker": "Developer guide",
      "icon": "scroll",
      "summary": "Every field of addon.json, how a .pkaddon file is built, the limits PolyKit checks, and how updates and version requirements work.",
      "keywords": [
        "manifest",
        "addon.json",
        "pkaddon",
        "package",
        "pack",
        "format",
        "version",
        "limits",
        "update",
        "gzip"
      ],
      "sections": [
        {
          "id": "fields",
          "title": "addon.json",
          "blocks": [
            [
              "table",
              [
                "Field",
                "Required",
                "What it is"
              ],
              [
                [
                  "`id`",
                  "Yes",
                  "2 to 40 lowercase letters, digits or dashes, starting with a letter. It names the addon's folder and must never change between versions."
                ],
                [
                  "`name`",
                  "Yes",
                  "The name people see, up to 60 characters."
                ],
                [
                  "`version`",
                  "Yes",
                  "`major.minor.patch`, like `1.4.0`. A suffix such as `1.4.0-beta.1` is allowed."
                ],
                [
                  "`description`",
                  "No",
                  "One or two sentences, shown in Settings. Up to 300 characters."
                ],
                [
                  "`author`",
                  "No",
                  "Your name or team, up to 100 characters."
                ],
                [
                  "`homepage`",
                  "No",
                  "An `https://` link for your addon."
                ],
                [
                  "`polykit`",
                  "No",
                  "The oldest PolyKit it works with, like `>={version}`. Older versions refuse to install it."
                ],
                [
                  "`main`",
                  "No",
                  "A `.js` file run in the main process. See [[addon-main-api]]."
                ],
                [
                  "`renderer.scripts`",
                  "No",
                  "`.js` files loaded into the window, in this order. See [[addon-app-api]]."
                ],
                [
                  "`renderer.styles`",
                  "No",
                  "`.css` files loaded into the window."
                ],
                [
                  "`mcp`",
                  "No",
                  "A `.js` file that adds AI tools. See [[addon-mcp]]."
                ],
                [
                  "`shortcuts`",
                  "No",
                  "Up to {fact:addonMaxShortcuts} keyboard shortcuts: `{ name, label, description?, keys, view?, after? }`. See [[addon-fit]]."
                ],
                [
                  "`notifications`",
                  "No",
                  "Up to {fact:addonMaxNotifications} kinds of alerts: `{ id, label, description?, default? }`. Each gets its own switch in Settings → Notifications. See [[addon-places]]."
                ],
                [
                  "`questionTypes`",
                  "No",
                  "Study Hub question types & their `card.data` field schemas: `{ name, label, description, fields, example? }`. Automatically exposed to AI via PolyKit's MCP server. See [[addon-fit#questions]]."
                ],
                [
                  "`logo`",
                  "No",
                  "A square `.png` (256×256 is ideal, 128 to 512 px, at most 256 KB, 8-bit RGB or RGBA). Shown when installing, in Settings → Addons and on the `.pkaddon` file itself."
                ],
                [
                  "`windows`",
                  "No",
                  "Scripts and styles for the desktop Kip (`kipPet`) and the Kip panel (`kipPanel`). See [[addon-windows]]."
                ]
              ]
            ],
            [
              "p",
              "Every path is relative to the addon folder and uses `/`. Paths may hold letters, digits, spaces, `.`, `_`, `-` and `/`, and never `..`. Every file the manifest names must be in the package."
            ]
          ]
        },
        {
          "id": "files",
          "title": "What goes in the package",
          "blocks": [
            [
              "p",
              "The packer takes every file in the folder, including sub-folders, and leaves out hidden files (names starting with `.`) and `node_modules`. Your main module may `require` other files you include, so you can split code into several modules."
            ],
            [
              "p",
              "App scripts and styles can also load pictures, fonts and sounds from the package through `polykit-addon://<id>/<path>`, for example `polykit-addon://hello-addon/img/logo.svg` in an `<img>` or in your CSS. PolyKit serves `.js`, `.css`, `.json`, `.svg`, `.png`, `.jpg`, `.gif`, `.webp`, `.woff`, `.woff2`, `.ttf`, `.mp3` and `.wav` files this way. Your `main` and `mcp` files are never served to the window."
            ],
            [
              "note",
              "npm packages are not installed for you. If your main module needs a library, bundle it into your own files first, with a tool such as esbuild, or use what Node.js and Electron already have."
            ]
          ]
        },
        {
          "id": "format",
          "title": "The .pkaddon format",
          "blocks": [
            [
              "p",
              "A `.pkaddon` file is gzip-compressed JSON, so anyone can open one and read what is inside:"
            ],
            [
              "code",
              "Inside a .pkaddon (after gunzip)",
              "{\n  \"format\": \"polykit-addon\",\n  \"formatVersion\": 1,\n  \"manifest\": { \"id\": \"hello-addon\", \"name\": \"Hello Addon\", \"version\": \"1.0.0\", \"main\": \"main.js\" },\n  \"files\": {\n    \"main.js\": { \"encoding\": \"utf8\", \"data\": \"exports.activate = …\" },\n    \"img/logo.png\": { \"encoding\": \"base64\", \"data\": \"iVBORw0KGgo…\" }\n  }\n}"
            ],
            [
              "p",
              "Text files (`.js`, `.cjs`, `.mjs`, `.json`, `.css`, `.html`, `.md`, `.txt`, `.svg`) are stored as UTF-8 and everything else as base64. You can build the file with any tool that writes this shape, but `scripts/pack-addon.js` is the easy way."
            ],
            [
              "facts",
              [
                [
                  "Package",
                  "{fact:addonMaxPkgMb} MB"
                ],
                [
                  "Unpacked",
                  "{fact:addonMaxUnpackedMb} MB"
                ],
                [
                  "Files",
                  "{fact:addonMaxFiles}"
                ]
              ]
            ],
            [
              "p",
              "PolyKit checks a package twice: when it arrives, and again when it unpacks it. A file that fails either check is never unpacked, and PolyKit says why."
            ]
          ]
        },
        {
          "id": "pack",
          "title": "Packing",
          "blocks": [
            [
              "code",
              "Terminal",
              "node pkaddon.js pack <addon-folder> [--out file.pkaddon]\n\n# Example\nnode pkaddon.js pack ./polykit-myuni --out ./dist/polykit-myuni-1.2.0.pkaddon"
            ],
            [
              "p",
              "`pack` runs `pkaddon check` first and refuses while it finds errors. Without `--out`, the file is `dist/<id>-<version>.pkaddon` in the addon folder. It leaves out dot-folders, `dist/`, `test/`, `tests/`, `node_modules/` (except installed `dependencies`), and `addons.json`, `listing.json` and `store/`, which only describe the addon to the store. You can also call the packer from your own build script:"
            ],
            [
              "code",
              "build.js",
              "const { buildPackage, parsePackage } = require('polykit/src/services/addonPackage');\nconst buf = buildPackage('./my-addon');          // gzip JSON Buffer\nparsePackage(buf, { appVersion: '999.0.0' });    // the same checks PolyKit runs\nrequire('fs').writeFileSync('my-addon.pkaddon', buf);"
            ]
          ]
        },
        {
          "id": "updates",
          "title": "Versions and updates",
          "blocks": [
            [
              "list",
              [
                "Installing a package whose `id` is already installed replaces that addon: right away when its main module has a `deactivate`, otherwise at the next start.",
                "An addon's settings, secrets and data folder belong to its `id`, so they carry over to new versions. Keep your saved formats backwards compatible, or migrate them in `activate`.",
                "Raise `polykit` when you start using an API that came in a newer PolyKit. Older apps then refuse the update instead of breaking."
              ]
            ]
          ]
        }
      ],
      "related": [
        "addon-guide",
        "addon-main-api",
        "addon-app-api"
      ]
    },
    {
      "id": "addon-main-api",
      "group": "developers",
      "title": "Main process API",
      "kicker": "Developer guide",
      "icon": "gear",
      "summary": "What an addon's main module gets in activate(api): actions for the window, settings and encrypted secrets, remote file sources, header rules, alert sources, quiz importers, capabilities, the shared timetable, notifications, menus and Electron.",
      "keywords": [
        "main",
        "activate",
        "deactivate",
        "ipc",
        "handle",
        "emit",
        "settings",
        "secrets",
        "password",
        "moodle",
        "shared data",
        "timetable",
        "attendance",
        "notify",
        "menu",
        "electron",
        "log",
        "data folder"
      ],
      "sections": [
        {
          "id": "module",
          "title": "The module",
          "blocks": [
            [
              "p",
              "The file named by `main` is a CommonJS module. PolyKit calls `activate(api)` once at start-up, before the window opens, and waits for it. `deactivate()` is called when PolyKit quits, and when the addon is updated, switched off or removed while PolyKit is open: stop timers, close windows and servers, and undo anything you did without `api`. It has 3 seconds. Without a `deactivate`, those changes wait for a restart. If `activate` throws or takes longer than 8 seconds, the addon is marked **Could not start**, what it registered is undone, its app scripts are not loaded, and any `api` call its code still makes throws."
            ],
            [
              "code",
              "main.js",
              "exports.activate = async (api) => {\n  api.log.info('starting', api.manifest.version);\n  // register actions, read settings, start timers…\n};\nexports.deactivate = async () => {};"
            ],
            [
              "warn",
              "Keep `activate` quick. PolyKit waits for it before opening the window, so start slow work (network calls, big files) without awaiting it, or do it in a sync hook."
            ]
          ]
        },
        {
          "id": "reference",
          "title": "Reference",
          "blocks": [
            [
              "table",
              [
                "Member",
                "What it does"
              ],
              [
                [
                  "`api.id`, `api.manifest`, `api.appVersion`",
                  "Your addon id, its checked manifest, and the running PolyKit version."
                ],
                [
                  "`api.dir`",
                  "The folder your addon was unpacked into. Treat it as read-only: it is replaced on every update."
                ],
                [
                  "`api.dataDir`",
                  "A folder for your own files, kept across updates. Create it with `fs.mkdirSync(api.dataDir, { recursive: true })` before use."
                ],
                [
                  "`api.data.readJson(file, fallback?)` / `.writeJson(file, data)` / `.deleteFile(file)`",
                  "Atomic JSON file helpers strictly confined inside `api.dataDir` (mode `0o600`). Use these for caches or snapshots instead of writing files by hand."
                ],
                [
                  "`api.html.parse(html)`",
                  "Parses HTML with PolyKit's bundled `cheerio` and returns a `$` selector function."
                ],
                [
                  "`api.log.info / warn / error(…)`",
                  "Writes to PolyKit's log, tagged with your id."
                ],
                [
                  "`api.ipc.handle(name, fn)`",
                  "Makes `fn(...args)` callable from your app scripts as `api.invoke(name, ...args)`. Names start with a letter, up to 64 characters of letters, digits and `:._-`. Return plain JSON."
                ],
                [
                  "`api.emit(name, payload)`",
                  "Sends an event to your scripts in every PolyKit window (`api.on(name, fn)`). Does nothing for a window that is closed."
                ],
                [
                  "`api.settings.get()` / `.set(obj)`",
                  "Plain JSON settings, saved in PolyKit's `config.json` under your id. `set` replaces them all."
                ],
                [
                  "`api.secrets.get(key)` / `.set(key, value)` / `.clear()`",
                  "Small secrets such as passwords and tokens, encrypted with the system keychain when it is available. `set(key, '')` deletes one. {ui:Clear All Credentials} removes them."
                ],
                [
                  "`api.onSignOut(fn)`",
                  "Runs when the person chooses {ui:Clear All Credentials}, after your secrets are gone. Clear the rest of a sign-in there: a user name in your settings, a cookie session, data cached from that account."
                ],
                [
                  "`api.fileSources.register(def)` / `.list()`",
                  "Registers a remote file source powering Offline Vault, Download Manager and linked note materials. See [[addon-lms-data]]."
                ],
                [
                  "`api.net.addHeaderRule({ urls, isActive?, setHeaders })`",
                  "Injects request headers (such as `Referer`) for matching URL patterns. Pass `isActive()` so multiple LMS addons never override each other's rules when signed out."
                ],
                [
                  "`api.downloads.*`",
                  "Confined course-file download helpers backed by PolyKit's `DownloadManager`: `available()`, `offlineVaultAvailable()`, `toAssetUrl(localPath)`, `fetchToCache(opts)`, `downloadToPath(opts)` and `saveWithDialog(opts)`."
                ],
                [
                  "`api.html.parse(html)` / `.parseFragment(html)`",
                  "Parses HTML using PolyKit's bundled cheerio. Use `parseFragment` for snippets so fragments are not wrapped in `<html>`/`<body>`."
                ],
                [
                  "`api.notifier.addSource({ id, check })`",
                  "Lets PolyKit ask your addon for alerts every 15 to 45 minutes, also while its window is closed. `id` is one of your manifest `notifications`. For an exact time, keep your own timer and call `api.notify`."
                ],
                [
                  "`api.study.addImportSource(def)` / `.registerQuestionParser(format, qtype, fn)`",
                  "Registers an assessment importer and LMS-specific question parsers for Study Hub."
                ],
                [
                  "`api.capabilities.provide(name, impl)` / `.get(name)` / `.list()`",
                  "Publishes or reads inter-addon capabilities (for example `coursework-hub`). Multiple providers can coexist under one name, and `when(name, fn)` runs for each one, now and later. See [[addon-extend]]."
                ],
                [
                  "`api.log.redact(secret)`",
                  "Scrubs a token or password from PolyKit logs."
                ],
                [
                  "`api.updates.status()` / `.check()` / `.onStatus(fn)`",
                  "PolyKit's update checker. `status()` returns `{ status, current, latest, installable, mode }` (`status` is `idle`, `checking`, `up-to-date`, `available`, `downloading`, `ready` or `error`), `check()` looks for a new version now, and `onStatus(fn)` calls `fn` with each change while your addon is on. Read-only: an addon cannot install an update or change where PolyKit looks for one."
                ],
                [
                  "`api.sharedData.read()`",
                  "A copy of the shared data snapshot: `schedule` and any sections addons save. Changing the copy changes nothing; save with `update`."
                ],
                [
                  "`api.sharedData.update(section, data)`",
                  "Saves `schedule` or a `<your-id>:<name>` section (for example `'myuni:attendance'`). Passing `null` clears it. Returns `false` when `schedule` belongs to another addon."
                ],
                [
                  "`api.sharedData.clear(section)`",
                  "Removes your `<your-id>:<name>` section (or `'schedule'` only when your addon owns it; a timetable the user typed comes back)."
                ],
                [
                  "`api.notify(title, body, { category?, once? })`",
                  "Shows a desktop notification. With `category` (an id from addon.json `notifications`) it follows that switch in Settings; with `once` each key shows only one time. See [[addon-places]]."
                ],
                [
                  "`api.menu.add({ label, view?, url?, where?, after? })`",
                  "Adds an item to the menu bar menu (`where: 'tray'`), the View menu (`'view'`) or both (`'both'`). It opens one of your views or an `https://` link. In the View menu it goes after the page `after` names (`'calendar'`, `'study'`…), or at the end, and shows the keys of your shortcut that opens the same view."
                ],
                [
                  "`api.electron`",
                  "Electron's `app`, `BrowserWindow`, `session`, `shell`, `Notification` and `dialog`, for things like a sign-in window or a file picker."
                ],
                [
                  "`api.store.getUserDataDir()`",
                  "PolyKit's data folder."
                ],
                [
                  "`api.store.legacyConfig(key)`",
                  "A copy of a top-level `config.json` key PolyKit itself does not use (settings an older build or a fork left there), or `null`. Read it in `activate()` to move it into `api.settings` or `api.secrets`. Best-effort: PolyKit drops keys it does not know the next time it saves its own settings, so `null` just means there is nothing to move."
                ],
                [
                  "`api.store.clearLegacyConfig(keys)`",
                  "Removes the keys you name (only those) from `config.json` through PolyKit's own store and returns the ones it removed. Call it after moving them so no old plain-text password stays on disk. Never write `config.json` yourself."
                ]
              ]
            ]
          ]
        },
        {
          "id": "actions",
          "title": "Actions and events",
          "blocks": [
            [
              "code",
              "main.js",
              "exports.activate = async (api) => {\n  api.ipc.handle('portal:status', async () => ({\n    success: true,\n    signedIn: Boolean(api.secrets.get('password')),\n    user: api.settings.get().username || '',\n  }));\n\n  api.ipc.handle('portal:save', async ({ username, password }) => {\n    if (!username || !password) return { success: false, message: 'Enter both fields.' };\n    api.settings.set({ ...api.settings.get(), username });\n    api.secrets.set('password', password);\n    api.emit('portal:changed', { signedIn: true });\n    return { success: true };\n  });\n};"
            ],
            [
              "p",
              "Handlers may be `async`. If one throws, the caller gets `{ success: false, message }` instead of an exception, so return `{ success, message }` objects consistently and your app code only needs one check."
            ],
            [
              "code",
              "Background job (main.js)",
              "let pollTimer = null;\n\nexports.activate = async (api) => {\n  pollTimer = setInterval(async () => {\n    const latest = await fetchSomething();\n    api.data.writeJson('state.json', latest);\n    api.notify('Update ready', 'New data arrived.', { category: 'alerts' });\n    api.emit('job:updated', latest);\n  }, 3 * 60 * 1000);\n  pollTimer.unref?.();\n};\n\nexports.deactivate = () => {\n  if (pollTimer) clearInterval(pollTimer);\n  pollTimer = null;\n};"
            ],
            [
              "p",
              "**Background jobs:** start periodic timers in `activate(api)` (with `.unref?.()`), clear them in `deactivate()`, persist job state in `api.data`, notify the user with `api.notify(..., { category })`, and push live updates to open windows with `api.emit()`."
            ]
          ]
        },
        {
          "id": "shared-data",
          "title": "The timetable and shared data",
          "blocks": [
            [
              "p",
              "`shared_data.json` holds data that Today, the Calendar, Kip, the notifier and the `polykit_timetable` AI tool all read. Fill it from your main module and the whole app follows."
            ],
            [
              "table",
              [
                "Section",
                "Read by",
                "Shape"
              ],
              [
                [
                  "`schedule`",
                  "Today timetable, Calendar, class alerts, menu bar, AI tool",
                  "The class timetable, saved in the shape in [[addon-mcp|data shapes]]. Other fields are dropped, so keep your own extra data (emails, credits, grades) in your own section or `api.data`."
                ],
                [
                  "`<your-id>:<name>`",
                  "Your own sections (`'myuni:attendance'`, `'myuni:academics'`…)",
                  "Any JSON, up to 8 MB for the whole file. Sections other than `schedule` must start with `<addon id>:`. Removing an addon clears all of its `<id>:*` sections (plus `schedule` only if that addon owned it, bringing back a timetable the user typed) along with its config and `api.dataDir`."
                ]
              ]
            ],
            [
              "code",
              "main.js",
              "const ok = api.sharedData.update('schedule', {\n  term: '202620',\n  termDescription: 'Spring 2026',\n  cachedAt: new Date().toISOString(),\n  courses: [/* … */],\n});"
            ],
            [
              "p",
              "`api.sharedData.update('schedule', ...)` records which addon wrote the section (`scheduleSource` is your id) and when (`scheduleSyncedAt`). It takes the place of a timetable the user typed, which PolyKit keeps aside, but never another addon's: then it returns `false`. `clear('schedule')` only succeeds when your addon owns `schedule`, and brings back the typed timetable kept aside; removing your addon does the same. If the user saves their own timetable in Settings, it replaces yours until your next sync."
            ],
            [
              "tip",
              "The window keeps its own copy for drawing. After saving, call `api.schedule.set(data)` in your app scripts, or run a sync, so Today updates at once."
            ]
          ]
        },
        {
          "id": "moodle",
          "title": "Connecting an LMS or external service",
          "blocks": [
            [
              "p",
              "PolyKit has no LMS client of its own. Connect any LMS or campus portal directly from your main module using Node/HTTP, keep tokens in `api.secrets`, call `api.log.redact(token)`, and plug into PolyKit through `api.fileSources.register`, `api.notifier.addSource`, `api.study.addImportSource`, `api.study.registerQuestionParser` and `api.capabilities.provide`. See [[addon-lms-data]]."
            ],
            [
              "note",
              "Only call LMS endpoints that change data when the user pressed a button that clearly asks for it. See the rules in [[addon-mcp]]."
            ]
          ]
        }
      ],
      "related": [
        "addon-app-api",
        "addon-login",
        "addon-mcp",
        "addon-manifest"
      ]
    },
    {
      "id": "addon-app-api",
      "group": "developers",
      "title": "App API",
      "kicker": "Developer guide",
      "icon": "grid",
      "summary": "What an addon's scripts can add to the PolyKit window: sidebar pages, Today cards, sheets, settings, Spotlight results, help pages, status chips, links, branding and sync hooks.",
      "keywords": [
        "renderer",
        "app",
        "window",
        "register",
        "view",
        "page",
        "sidebar",
        "widget",
        "today card",
        "bento",
        "overlay",
        "sheet",
        "settings",
        "spotlight",
        "help",
        "brand",
        "status",
        "chip",
        "link",
        "sync",
        "hydrate",
        "schedule",
        "kip",
        "mcp",
        "css",
        "theme"
      ],
      "sections": [
        {
          "id": "register",
          "title": "Registering",
          "blocks": [
            [
              "p",
              "Each script in `renderer.scripts` is loaded in order with a normal `<script>` tag. One of them calls `PolyKitAddons.register(id, init)` with your manifest id. PolyKit calls `init(api)` after all your scripts have loaded and waits up to 8 seconds for it."
            ],
            [
              "code",
              "app.js",
              "PolyKitAddons.register('my-addon', async (api) => {\n  // api.id, api.name, api.version\n  // add pages, cards, settings… here\n});"
            ],
            [
              "p",
              "`init` runs after the core features start and before the Today board is drawn, so cards you register can be placed on the first draw. Scripts share one page with PolyKit: wrap your code in the `init` function, and give your element ids and CSS classes a prefix, such as your addon id."
            ],
            [
              "warn",
              "The window has a strict content security policy. Scripts only load from PolyKit itself and from `polykit-addon://`. Inline `<script>` tags and `onclick=\"…\"` attributes in your HTML do not run: attach listeners in code instead. To reach the internet, call your main module.",
              "Content security policy"
            ]
          ]
        },
        {
          "id": "basics",
          "title": "Basics",
          "blocks": [
            [
              "table",
              [
                "Member",
                "What it does"
              ],
              [
                [
                  "`api.invoke(name, ...args)`",
                  "Calls a handler your main module registered. Returns a promise."
                ],
                [
                  "`api.on(name, fn)`",
                  "Listens for `api.emit` from your main module. Returns a function that stops listening."
                ],
                [
                  "`api.toast(text)`",
                  "Shows a short message at the bottom of the window."
                ],
                [
                  "`api.render()`",
                  "Redraws Today, the menu bar summary and the status chips."
                ]
              ]
            ]
          ]
        },
        {
          "id": "storage",
          "title": "Your own storage",
          "blocks": [
            [
              "p",
              "`api.storage` keeps small JSON values for your page scripts: lists, choices, what the person typed. `api.storage.get(key, fallback)` reads one, `set(key, value)` saves one (`null` removes it), and `remove(key)`, `keys()` and `clear()` do what they say. Your Kip window scripts see the same values."
            ],
            [
              "p",
              "When the person removes your addon, PolyKit wipes its storage at the next start, along with its settings, secrets and data folder. So keep your page data here, not in `localStorage` under a key you made up, which would stay behind. One value can be 512 KB of JSON and all of them 2 MB; bigger data belongs in a file from your main module (`api.data.writeJson`)."
            ],
            [
              "code",
              "JavaScript",
              "const courses = api.storage.get('courses', []);\ncourses.push({ code: 'CS101' });\napi.storage.set('courses', courses);"
            ]
          ]
        },
        {
          "id": "views",
          "title": "Pages in the sidebar",
          "blocks": [
            [
              "p",
              "`api.views.add(def)` adds a page to the sidebar, after PolyKit's own, and returns its `<section>` element. People can move or remove it in Today's Customize mode like any other page. {kbd:nav.page1} to {kbd:nav.page9} follow the sidebar's order, so your page gets a number key while it is among the first nine. `spotlight: [{ label, run? }]` adds search commands for the page; `run` opens something inside it, such as one of its tabs."
            ],
            [
              "table",
              [
                "Field",
                "What it is"
              ],
              [
                [
                  "`id`",
                  "Lowercase letters, digits and dashes. Must not clash with another page."
                ],
                [
                  "`title`",
                  "The page title in the top bar and Spotlight."
                ],
                [
                  "`navLabel`",
                  "A shorter sidebar label, if needed."
                ],
                [
                  "`icon`",
                  "SVG markup for the sidebar, about 15 by 15 pixels, using `currentColor`."
                ],
                [
                  "`html`",
                  "The page's markup."
                ],
                [
                  "`badgeId`",
                  "Adds a small counter to the sidebar button with this element id. Set its text and remove the `hidden` class to show it."
                ],
                [
                  "`spotlight`",
                  "`[{ label }]`: names people can type in Spotlight to open the page."
                ],
                [
                  "`onShow()`, `onHide()`",
                  "Called when the page opens or closes. Pass these directly to `api.views.add` instead of internal view registries."
                ],
                [
                  "`lazyLoad()`",
                  "Called the first time the page opens, for work you would rather not do at start-up."
                ]
              ]
            ],
            [
              "p",
              "`api.views.show(id)` opens any page, yours or PolyKit's (`dashboard`, `tasks`, `calendar`, `study`, `ide`, `settings`, `help`). With `layout: 'full'`, a page gets the whole area and scrolls itself, as a board or a map needs. Your ids are your own: when another addon has a page or a card with the same id, both stay, and yours goes by `<addon id>-<id>` on the page. So write your CSS for classes that start with your addon id, not for `#view-<id>`, and your styles never touch PolyKit or another addon."
            ],
            [
              "p",
              "`api.overlays.add(html)` adds sheets, drawers and menus at the end of the page and returns their container. Use `api.ui.confirm({ title, text, confirmLabel?, cancelLabel?, danger? })` for themed confirmation sheets (resolves `true` or `false`). PolyKit's own classes (`card`, `btn`, `btn-primary`, `input`, `select`, `pill`, `section-heading`, `hidden`) work inside your views and cards, and follow the light and dark themes."
            ]
          ]
        },
        {
          "id": "widgets",
          "title": "Cards on Today",
          "blocks": [
            [
              "p",
              "`api.widgets.register(spec, { autoAdd })` adds a card to the Today shelf. With `autoAdd: true` PolyKit also places it on the board the first time your addon runs, in the first free spot; `autoAdd: { x, y, shareWith }` asks for a spot instead (12 columns, rows of 40 px), and with `shareWith` that card gives up the top of its space rather than moving down, wherever it sits (without room to share, your card goes to the first free spot). After that the user decides where it lives, and {ui:Reset layout} puts it back where you asked. A card always keeps its place and size: when yours has nothing to show, say what will be there instead of hiding it. If you do hide its root with the `hidden` class, PolyKit writes **Nothing to show right now** in its place. Renamed a card in a new version of your addon? Pass `formerIds: ['old-id']` (up to 5) and a card saved on Today under an old id moves to the new one, keeping its place and size. For a figure on Stat Cards or a button on Up Next, see [[addon-places]]."
            ],
            [
              "code",
              "app.js",
              "api.widgets.register({\n  id: 'myuni-summary',\n  title: 'Campus Summary',\n  defaultSize: { w: 4, h: 6 },\n  minSize: { w: 3, h: 4 },\n  html: '<div class=\"card\" id=\"myuni-sum-card\"><div class=\"section-heading\"><span>Campus Summary</span></div><div id=\"myuni-sum-body\"></div></div>',\n  update(_data, { root }) {\n    const rows = myRecords?.courses || [];\n    root.querySelector('#myuni-sum-body').textContent = rows.length ? `${rows.length} courses` : 'Not synced yet';\n  },\n}, { autoAdd: true });"
            ],
            [
              "p",
              "`update()` runs every time Today redraws. Use `html` for simple cards, or pass `root: (doc) => element` for markup you built yourself. Look at PolyKit's own cards in `src/renderer/features/today/widgets/` for every field a card can have."
            ]
          ]
        },
        {
          "id": "settings",
          "title": "Settings, help and Spotlight",
          "blocks": [
            [
              "table",
              [
                "Member",
                "What it does"
              ],
              [
                [
                  "`api.settings.addSection({ title, html, section?, position? })`",
                  "Adds a card under Settings → **Addons** (or another section with `section`, at `start` or `end`) and returns it. For a single setting, `api.settings.addRow` puts it inside PolyKit's own sections (`accounts`, `calendar`, `appearance`, `general`, `notifications`, `study`, `data`, `about`, `addons`). For an addon with a lot to set, `api.settings.addPage({ title?, html? })` gives it its own entry in the list of Settings. `before` and `after` put a row or card beside a named one of PolyKit's. See [[addon-fit]]."
                ],
                [
                  "`api.updates.status()` / `.check()` / `.onStatus(fn)`",
                  "The same update checker as in your main module, for the page: show your own notice when `status` becomes `available`, or check before something that needs a newer PolyKit. Returns an unsubscribe function from `onStatus`."
                ],
                [
                  "`api.help.addPages([page, …])` / `.open(pageId, sectionId?)`",
                  "Adds Help pages in the same format as PolyKit's own (`src/shared/helpDocs.js`), or opens a Help page programmatically. They go under **Addons** unless you set `group` or place them with `after` or `before`. Page ids must be unique, so prefix them with your id. See [[addon-fit]]."
                ],
                [
                  "`api.spotlight.addProvider(fn)` / `.addScope(def)` / `.addCourseProvider(fn)`",
                  "`addProvider` adds free-form Spotlight results (`[{ label, sub?, badge?, searchText?, action }]`). `addScope` registers a scoped prefix (e.g. `course`, `assign`, `quiz`), and `addCourseProvider` supplies course entries."
                ],
                [
                  "`api.coursework.registerProvider(def)` / `.list(kind, ctx)` / `.providers()`",
                  "Publishes normalized courses, assignments, assessments, grades, announcements, materials and messages to Today, Calendar, Study Hub and Kip. See [[addon-lms-data]]."
                ],
                [
                  "`api.accounts.register(def)` / `.list()`",
                  "Adds an account card under Settings → **Accounts** with connect and sign-out actions. Supply optional `getUser()` returning `{ displayName?, fullname?, name?, username?, avatarUrl? }` to populate the sidebar Account card and Today greeting."
                ],
                [
                  "`api.hub.addTab(def)` / `.show(tab)`",
                  "Adds a tab to the active Coursework Hub addon (whoever provides `coursework-hub`). See [[addon-places]]."
                ],
                [
                  "`api.surfaces.addAction(def)` / `.list()`",
                  "Puts a button on top of Tasks or Today, or in the Study Hub. The places are in [[addon-places#surfaces]]."
                ],
                [
                  "`api.study.addImportSource(def)`",
                  "Registers a quiz/assessment import source in Study Hub."
                ],
                [
                  "`api.capabilities.provide(name, impl)` / `.get(name)` / `.list(name)`",
                  "Publishes or consumes renderer capabilities such as `coursework-hub`. `when(name, fn)` runs for every provider, now and later; `list(name)` gives those there now. See [[addon-login]]."
                ],
                [
                  "`api.ui.sheet(opts)` / `api.ui.popover(opts)` / `api.ui.confirmSubmission(opts)` / `api.ui.openDocumentViewer(opts)` / `api.ui.wireSplitSidebar(opts)`",
                  "Opens sheets, small panels under a button or selected words, guarded submission confirmations and sanitized document viewers, or wires a shared resizable/collapsible split-view sidebar (`syncGroup`)."
                ]
              ]
            ],
            [
              "code",
              "app.js",
              "api.spotlight.addProvider((q) => {\n  if (!/attend/i.test(q)) return [];\n  return [{ label: 'Attendance Health', sub: 'My Uni addon', badge: 'Addon',\n            searchText: 'attendance absences', action: () => api.views.show('myuni-academics') }];\n});"
            ]
          ]
        },
        {
          "id": "chrome",
          "title": "Branding, links and status",
          "blocks": [
            [
              "table",
              [
                "Member",
                "What it does"
              ],
              [
                [
                  "`api.brand.set({ … })`",
                  "`name` and `sub` change the sidebar title and subtitle, `footer` the line under Today and `title` the window title."
                ],
                [
                  "`api.links.add({ label, url, title? })`",
                  "Adds a link under **Web Links** in the sidebar (opens in the user's browser). Users can edit, reorder, or hide addon links from Today's Customize mode and restore them from **Add → From installed addons**."
                ],
                [
                  "`api.status.add({ id, label, isOnline, title?, onClick? })`",
                  "Adds a connection chip to the sidebar account card. `isOnline()` returns true or false, and `label` may be a function of it, like `(on) => on ? 'Portal Live' : 'Portal Offline'`."
                ],
                [
                  "`api.status.refresh()`",
                  "Redraws every chip. `api.render()` does this too."
                ],
                [
                  "`api.kip.addLines(bank, lines)` / `.addSignal(def)`",
                  "Adds speech lines and context-aware alert/calm signals (`addon_alert`, `addon_warn`, `addon_ok`, `addon_milestone`) to Kip on Today."
                ],
                [
                  "`api.kip.progress()` / `.appearance()` / `.sceneSvg(opts)` / `.awardXp(n, { reason })` / `.say(text)`",
                  "Reads Kip's level and looks, draws him at his desk, gives him XP for real effort (removed with the addon), and makes him speak, on Today or on the desktop. See [[addon-places#kip]]."
                ],
                [
                  "`api.kip.addUnlocks(list)` / `.addChoice(def)`",
                  "Lists rewards on the Levels shelf of Kip's wardrobe and adds a choice to its Wear or Room shelf."
                ],
                [
                  "`api.kip.addCosmetics(list)`",
                  "Gives Kip hats, ears and glasses to wear and things for his desk and room, as pixel pictures in plain data. See [[addon-places#kip]]."
                ],
                [
                  "`api.stage.open(def)`",
                  "Opens one layer over the whole window, over a dimmed page or filling the screen, for a game, a focus mode or a slideshow. See [[addon-places#stage]]."
                ],
                [
                  "`api.pomodoro.state()` / `.onChange(fn)` / `.addAction(def)`",
                  "Reads the Pomodoro timer, hears its changes, and offers something to do in a break a finished focus session earned. See [[addon-places#pomodoro]]."
                ],
                [
                  "`api.topbar.addButton(def)`",
                  "Adds your own button to the top bar, beside Search, Pomodoro and Sync, with the built-in buttons' look and hover card. You decide when it shows. See [[addon-places#topbar]]."
                ],
                [
                  "`api.mcp.addToolCard({ name, description })`",
                  "Lists your addon's MCP tools on the **AI Integration & MCP** page."
                ]
              ]
            ]
          ]
        },
        {
          "id": "sync",
          "title": "Syncing",
          "blocks": [
            [
              "p",
              "Sync hooks run with PolyKit's own sync: at start-up, about once an hour, and when the user presses {ui:Sync All}. A hydrate hook runs first, before anything goes online, so saved data shows at once."
            ],
            [
              "code",
              "app.js",
              "let myRecords = null;\n\napi.sync.onHydrate(async () => {\n  const res = await api.invoke('cache:get');\n  if (res?.records) myRecords = res.records;\n});\n\napi.sync.register(async ({ force, reason }) => {\n  const res = await api.invoke('portal:sync', { force, reason });\n  if (!res?.success) return;\n  if (res.schedule) api.schedule.set(res.schedule);   // also redraws Today\n  myRecords = res.records || null;\n  api.render();\n});"
            ],
            [
              "p",
              "Hooks from different addons run side by side, and an error in one never stops the others or PolyKit's own sync. Let a failed sync throw (or reject) with a message the person can read: after {ui:Sync All} PolyKit shows it instead of \"Everything synced\". `api.sync.run()` starts a full sync yourself, for example after the user signs in."
            ],
            [
              "p",
              "`api.schedule.get()` and `api.schedule.set(data)` read and replace the timetable the window shows, in the same shape as `shared_data.json` (other fields are dropped; `set` returns `false` while another addon's timetable is showing). Save it from your main module with `api.sharedData.update('schedule', data)` so it survives a restart. Use `api.schedule.decorateCourse(fn)` to add small status pills to courses on the weekly grid. `reason` in a sync hook is `'manual'` when the person pressed Refresh."
            ]
          ]
        }
      ],
      "related": [
        "addon-main-api",
        "addon-login",
        "addon-mcp",
        "addon-guide"
      ]
    },
    {
      "id": "addon-login",
      "group": "developers",
      "title": "Signing in to sites",
      "kicker": "Developer guide",
      "icon": "key",
      "summary": "Give your addon its own account card and sign-in window, single sign-on included. PolyKit has no sign-in of its own: LMS and campus addons own theirs.",
      "keywords": [
        "login",
        "sign in",
        "sso",
        "single sign-on",
        "saml",
        "oauth",
        "microsoft",
        "google",
        "account",
        "token",
        "campus"
      ],
      "sections": [
        {
          "id": "card",
          "title": "Your account card",
          "blocks": [
            [
              "p",
              "`api.accounts.register` adds a card under Settings → **Accounts** and feeds the Account card in the sidebar. It is for any kind of account: a course site, a club, a cloud drive. When it brings the person's courses and your addon has no `api.coursework.registerProvider`, add `courses: true`, so Today asks to connect it. (PolyKit 4.4)"
            ],
            [
              "code",
              "app.js",
              "api.accounts.register({\n  id: 'portal',\n  label: 'Student Portal',\n  description: 'Records and timetable from your university.',\n  isConnected: () => signedIn,\n  statusLabel: () => (signedIn ? userName : 'Not connected'),\n  getUser: () => (signedIn ? { name: userName, siteUrl: SITE } : null),\n  openConnect: () => api.invoke('portal:signIn'),\n  signOut: () => api.invoke('portal:signOut'),\n});"
            ],
            [
              "p",
              "For a username and password form, open it with `api.ui.sheet`. Keep what you save with `api.secrets`, keep it out of the log with `api.log.redact`, and clear the rest in `api.onSignOut`, which runs when the person chooses **Clear All Credentials**."
            ]
          ]
        },
        {
          "id": "sso",
          "title": "Single sign-on in its own window",
          "blocks": [
            [
              "p",
              "Open the university sign-in page in a separate window and take only what your site hands back. The person types their password on the university page, never into your addon."
            ],
            [
              "code",
              "main.js",
              "exports.activate = async (api) => {\n  const { BrowserWindow, session } = api.electron;\n\n  api.ipc.handle('portal:signIn', () => new Promise((resolve) => {\n    const win = new BrowserWindow({\n      width: 480, height: 720, title: 'Sign in',\n      webPreferences: { session: session.fromPartition('myuni-sso'), sandbox: true },\n    });\n    const onUrl = (event, url) => {\n      if (!url.startsWith('https://portal.myuni.edu/signed-in')) return;\n      event.preventDefault();\n      const token = new URL(url).searchParams.get('token');\n      if (token) { api.secrets.set('token', token); api.log.redact(token); }\n      resolve(token ? { success: true } : { success: false, message: 'Sign-in did not return a token.' });\n      win.close();\n    };\n    win.webContents.on('will-redirect', onUrl);\n    win.webContents.on('will-navigate', onUrl);\n    win.on('closed', () => resolve({ success: false, message: 'Sign-in was closed.' }));\n    win.loadURL('https://portal.myuni.edu/login');\n  }));\n};"
            ],
            [
              "warn",
              "Never read or store the single sign-on password. Use a separate session partition so its cookies stay apart from PolyKit's, and check that the result really came from the sign-in you started.",
              "Sign-in pages"
            ]
          ]
        },
        {
          "id": "others",
          "title": "Adding to another addon's sign-in",
          "blocks": [
            [
              "p",
              "Some addons let others add a sign-in preset, or finish a sign-in for them. Each one documents this itself: run `node pkaddon.js installed` to see what yours offer, and reach it with `api.capabilities.when`, so your addon still works without them. See [[addon-extend]]."
            ]
          ]
        }
      ],
      "related": [
        "addon-app-api",
        "addon-main-api",
        "setup"
      ]
    },
    {
      "id": "addon-mcp",
      "group": "developers",
      "title": "AI tools, data and safety",
      "kicker": "Developer guide",
      "icon": "shield",
      "summary": "How to add MCP tools for AI assistants, the timetable data shape the whole app reads, and the rules every addon should follow to keep students safe.",
      "keywords": [
        "mcp",
        "ai",
        "tool",
        "assistant",
        "claude",
        "registerTool",
        "zod",
        "annotations",
        "read only",
        "schedule",
        "timetable",
        "shape",
        "security",
        "privacy",
        "rules",
        "publish"
      ],
      "sections": [
        {
          "id": "mcp",
          "title": "Adding AI tools",
          "blocks": [
            [
              "p",
              "The file named by `mcp` exports `register(opts)`. PolyKit calls it while its MCP server starts, both inside the app and when an AI app starts PolyKit's server on its own. It runs in neither your main module's process nor the window, so share data through `shared_data.json` or files in your data folder, not through variables."
            ],
            [
              "code",
              "mcp.js",
              "exports.register = ({ server, z, addon, sharedData, registerTool, describeActions, annotations }) => {\n  const ACTIONS = {\n    summary: { note: 'attendance per course with the absence percentage' },\n  };\n  registerTool(server, {\n    name: 'myuni_attendance',\n    description: `Attendance from My Uni. Read-only. Inputs: \\`action\\`. Actions: ${describeActions(ACTIONS)}.`,\n    actions: ACTIONS,\n    shape: {},                                // extra zod fields: { course: z.string().optional() }\n    annotations: annotations.READ_ONLY_ANNOTATIONS,\n    run: () => {\n      const snap = sharedData.read() || {};\n      return snap['myuni:attendance'] || { error: 'Not synced yet. Open PolyKit and sync.' };\n    },\n  });\n};"
            ],
            [
              "table",
              [
                "Option",
                "What it is"
              ],
              [
                [
                  "`server`",
                  "The MCP server. `registerTool` is the easy way to add a tool to it."
                ],
                [
                  "`z`",
                  "The zod library, for input fields."
                ],
                [
                  "`data`",
                  "`{ dir, readJson(file, fallback?), writeJson(file, value), deleteFile(file) }`: your addon's own `api.dataDir`, the same folder your main module uses."
                ],
                [
                  "`html`",
                  "`{ parse(html) }`: parses HTML with PolyKit's bundled cheerio, even in the stand-alone stdio MCP server."
                ],
                [
                  "`polykit`",
                  "PolyKit's own AI tools, so yours can do anything they do. `polykit.list()` names them; `await polykit.call('polykit_notes_write', { action: 'create_page', title: 'Week 3' })` runs one with the same checks and gives back the same result an AI app gets. A refused call throws an `Error` with the tool's own message."
                ],
                [
                  "`tasks`, `study`",
                  "Quick reads (`tasks.list()`, `study.decks()`, `study.deck(id)`). To change things, call PolyKit's tool through `polykit.call`."
                ],
                [
                  "`sharedData`",
                  "`sharedData.read()`: a copy of the shared data snapshot, with your sections under their full names (`snap['myuni:attendance']`). Read-only: save from your main module with `api.sharedData.update`."
                ],
                [
                  "`addon`",
                  "`{ id, name }` of your addon."
                ],
                [
                  "`annotations`",
                  "`READ_ONLY_ANNOTATIONS` and the other labels PolyKit's tools use."
                ]
              ]
            ],
            [
              "p",
              "Name tools with your addon id as a prefix (`_` instead of `-`), keep them read-only where you can, and say in the description exactly what each one returns. A tool that changes things, itself or through `polykit.call`, gets `WRITE_ANNOTATIONS` (or `DESTRUCTIVE_WRITE_ANNOTATIONS`), so the AI app asks the person as it would for PolyKit's own tool. A tool that throws while registering is skipped, and the rest of the server keeps working."
            ]
          ]
        },
        {
          "id": "shape",
          "title": "The timetable shape",
          "blocks": [
            [
              "p",
              "Today, the Calendar, Kip, the class alerts, the menu bar and the `polykit_timetable` tool all read this one shape, whether the user typed it in or your addon saved it:"
            ],
            [
              "code",
              "schedule",
              "{\n  \"term\": \"202620\",\n  \"termDescription\": \"Spring 2026\",\n  \"cachedAt\": \"2026-02-01T08:00:00.000Z\",\n  \"courses\": [{\n    \"id\": \"20412\",                         // any stable id for the section\n    \"subject\": \"CS\", \"courseNumber\": \"2110\",\n    \"title\": \"Data Structures\",\n    \"instructor\": \"Dr. Lee\",\n    \"meetings\": [{\n      \"days\": [\"SUN\", \"TUE\"],              // SUN MON TUE WED THU FRI SAT\n      \"beginTime\": \"0900\", \"endTime\": \"1015\",\n      \"building\": \"B12\", \"room\": \"101\", \"locationLabel\": \"B12 101\"\n    }]\n  }]\n}"
            ],
            [
              "p",
              "Since PolyKit 4.2 a timetable may also have `termStart`, `termEnd`, `holidays` and `weeks`, and a meeting may list its `weeks`, for classes that alternate. Leave out what your system does not know: what the person set for the same `term` is kept. Courses with no meetings show as unscheduled. The timetable keeps only these fields; your own `<id>:` sections may hold any JSON. The weekend days come from the user's setting; on Automatic they follow the computer's region. The first day of the week works the same way."
            ]
          ]
        },
        {
          "id": "rules",
          "title": "Rules for a safe addon",
          "blocks": [
            [
              "list",
              [
                "**Read, don't act.** Never submit, register, drop, pay or post on a student's behalf without a button they pressed that says exactly that.",
                "**Keep secrets secret.** Passwords and tokens go in `api.secrets`, never in settings, logs, `shared_data.json` or errors shown on screen.",
                "**Talk only to the services you need.** Don't send student data anywhere else, and say in your description which sites the addon reaches.",
                "**Be polite to campus servers.** Sync at most as often as PolyKit does, cache what you fetch, and back off when a server is slow or says no.",
                "**Fail quietly.** Catch errors in hooks and handlers, return `{ success: false, message }`, and let PolyKit keep working without you.",
                "**Respect the user's choices.** Don't override settings they picked, and clean your own data folder when they clear their sign-in."
              ]
            ],
            [
              "warn",
              "An addon runs with all of PolyKit's access. Publish its source where you can, so students and their campus can see what it does.",
              "Be open"
            ]
          ]
        },
        {
          "id": "share",
          "title": "Sharing your addon",
          "blocks": [
            [
              "p",
              "A `.pkaddon` file can be shared like any other file: on a website, in a release on a code host, or in a class group. Tell people what it does, which PolyKit version it needs, and how to remove it (the Addon Store → **Installed** → {ui:Remove…})."
            ],
            [
              "p",
              "**Your own repository.** People add your GitHub repository to the Addon Store by its link, and get your addons and their updates from there. PolyKit's public Action keeps it in order for you. Put your addon at the top of a repository, or several in folders directly inside it, and add this file as `.github/workflows/addons.yml`:"
            ],
            [
              "code",
              ".github/workflows/addons.yml",
              "name: Addons\non:\n  push:\n    branches: [main]\n  pull_request:\n  workflow_dispatch:\npermissions:\n  contents: write\nconcurrency:\n  group: addons-${{ github.ref }}\njobs:\n  addons:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - uses: AL-Sayed1/polykit/.github/actions/addon-list@main"
            ],
            [
              "p",
              "A pull request checks, tests and packs every addon, and fails one that changed without a new `version` (editing a top-level `.md` file needs none). A push to `main` releases each new version as `<id>-v<version>` with the file `<id>.pkaddon`, and writes `addons.json`: the file's address, SHA-256, size, version and the PolyKit it needs, with the logo and what the addon can reach. Do not edit `addons.json` by hand."
            ],
            [
              "p",
              "**Its page in the store** comes from `listing.json` beside `addon.json`. All of it is optional, and changing it needs no new version:"
            ],
            [
              "code",
              "listing.json",
              "{\n  \"category\": \"Question types\",\n  \"tags\": [\"Geography\", \"Maps\"],\n  \"summary\": \"One line about it.\",\n  \"description\": [\"A paragraph.\", \"Another one.\"],\n  \"pictures\": [\n    { \"file\": \"store/1.webp\", \"caption\": \"What this picture shows\" }\n  ]\n}"
            ],
            [
              "list",
              [
                "`category` is one of **Courses**, **Study tools**, **Question types**, **Themes** and **Miscellaneous**. PolyKit owns this list, so the store stays tidy. Anything more exact is a tag; a tag that repeats a category is left out.",
                "`tags`: up to 8 words of up to 24 characters. The filter and the search use them.",
                "`description`: up to 12 paragraphs of plain text.",
                "`pictures`: up to 8 PNG, JPEG or WebP files of up to 1 MB, best at 16:10 (1280×800). The first one is on the addon’s card. Keep them in a `store` folder, which is not packed.",
                "**What’s new** comes from your release notes: `.github/release-notes/<id>-v<version>.md` or `v<version>.md`, as short `- ` lines."
              ]
            ],
            [
              "p",
              "**Links.** `polykit://repository?url=https://github.com/you/your-repository` on a website opens PolyKit with your repository, ready to add, and `polykit://store/<addon id>` opens an addon’s page. Both only show it: the person decides."
            ],
            [
              "p",
              "**Several repositories, one link.** An `addons.json` you write yourself can point to others: `{ \"format\": 1, \"name\": \"My addons\", \"repositories\": [\"https://raw.githubusercontent.com/you/one/main/addons.json\"] }`. People add it like any repository. When an addon leaves one of your repositories for another on the same GitHub account, it goes on updating from there for everybody who has both, with all it saved."
            ],
            [
              "p",
              "If your addons need a build step, give the Action `with: build:` and your command. A list on another website works too: any https address of an `addons.json` in the same format."
            ],
            [
              "note",
              "If your addon talks to a campus system, check your campus's IT rules first. Some do not allow automated access, even read-only."
            ]
          ]
        }
      ],
      "related": [
        "addon-guide",
        "addon-main-api",
        "mcp-tools"
      ]
    }
  ]);
})(typeof window !== 'undefined' ? window : globalThis);

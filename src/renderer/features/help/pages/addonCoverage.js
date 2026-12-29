// GENERATED from docs/addon-coverage.json by scripts/build-addon-skill.js. Change the JSON, then: npm run docs:sync
(function attachHelpPagesAddonCoverage(pkRoot) {
  'use strict';
  const Docs = pkRoot.PolyKitHelpDocs || require('../../../../shared/helpDocs.js');

  Docs.addPages([{
    "id": "addon-coverage",
    "group": "developers",
    "after": "addon-content",
    "title": "What addons can do",
    "kicker": "Developer guide",
    "icon": "puzzle",
    "summary": "Every part of PolyKit, what an addon can do with it, what is refused and why, and what is not there yet.",
    "keywords": [
      "coverage",
      "hooks",
      "supported",
      "compatibility",
      "stable",
      "unstable",
      "deprecated",
      "request",
      "limits"
    ],
    "related": [
      "addon-content",
      "addon-app-api",
      "addon-main-api"
    ],
    "sections": [
      {
        "id": "entities",
        "title": "Your things",
        "blocks": [
          [
            "table",
            [
              "",
              "See it and hear of changes",
              "Add to it",
              "Change it",
              "Act on it"
            ],
            [
              [
                "Note pages",
                "`api.notes.onChange`",
                "`api.notes.create`",
                "`api.notes.write`",
                "`api.content.addAction`"
              ],
              [
                "Notebooks",
                "`api.notes.onChange`",
                "`api.notes.create`",
                "`api.notes.update`",
                "`api.content.addAction`"
              ],
              [
                "Journal days",
                "`api.notes.onChange`",
                "`api.notes.writeJournal`",
                "`api.notes.writeJournal`",
                "Partly: `api.navigate.open`, opens a day; days have no menu actions"
              ],
              [
                "Study decks",
                "`api.decks.onChange`",
                "`api.decks.create`",
                "`api.decks.update`",
                "`api.content.addAction`"
              ],
              [
                "Cards and questions",
                "`api.cards.onChange`",
                "`api.cards.create`",
                "`api.cards.update`",
                "`api.content.addAction`"
              ],
              [
                "Tasks",
                "`api.tasks.onChange`",
                "`api.tasks.create`",
                "`api.tasks.update`",
                "`api.tasks.addAction`"
              ],
              [
                "Study progress (how far each card is)",
                "`api.progress.onChange`",
                "`api.progress.write`",
                "`api.progress.write`",
                "`api.study.mountQuestion`"
              ],
              [
                "Reviews",
                "`api.reviews.onChange`",
                "`api.reviews.append`",
                "No: history is append-only",
                "`api.study.mountQuestion`"
              ],
              [
                "Practice exam results",
                "`api.exams.onChange`",
                "`api.exams.write`",
                "`api.exams.write`",
                "No: a result is something to look at, not to act on"
              ],
              [
                "Attachments (pictures, files, audio)",
                "Partly: `api.attachments.read`, reads one you know of; there are no change events",
                "`api.attachments.add`",
                "No: files are stored by their content, so a changed file is a new attachment",
                "Not yet"
              ],
              [
                "Documents in the reader",
                "`api.documents.onChange`",
                "`api.documents.open`",
                "`api.documents.write`",
                "`api.documents.open`"
              ],
              [
                "Calendar events",
                "Partly: `api.calendars.onChange`, imported files and subscriptions; what a feed fetches has no change events",
                "No: PolyKit has no events of its own; add a layer (api.calendar.addLayer) or a task",
                "No: imported calendars are read-only copies of their source",
                "Not yet"
              ],
              [
                "Imported calendars",
                "`api.calendars.onChange`",
                "`api.calendars.write`",
                "`api.calendars.write`",
                "`api.calendars.remove`"
              ],
              [
                "Class schedule",
                "`api.timetable.onChange`",
                "`api.schedule.set`",
                "`api.schedule.set`",
                "`api.schedule.decorateCourse`"
              ],
              [
                "Coursework courses and remote files",
                "`api.coursework.list`",
                "`api.coursework.registerProvider`",
                "No: course content belongs to the external LMS provider",
                "`api.fileSources.register`"
              ],
              [
                "Pinned assignments",
                "`api.stars.onChange`",
                "`api.stars.set`",
                "`api.stars.set`",
                "No: a pin has no actions of its own; coursework has"
              ],
              [
                "Assignments, submissions, quizzes and grades",
                "`api.coursework.list`",
                "`api.ui.confirmSubmission`",
                "No: grades and results belong to the external LMS provider",
                "`api.ui.confirmSubmission`"
              ],
              [
                "Saves of notes, decks, cards and tasks (beforeSave)",
                "Partly: `api.notes.beforeSave`, imports, cards made from note text and bulk edits are checked after saving, and only report",
                "`api.tasks.beforeSave`",
                "`api.decks.beforeSave`",
                "No: the person's own save is never refused"
              ]
            ]
          ]
        ]
      },
      {
        "id": "screens",
        "title": "Screens",
        "blocks": [
          [
            "table",
            [
              "",
              "See it and hear of changes",
              "Add to it",
              "Change it",
              "Act on it"
            ],
            [
              [
                "Today",
                "`api.today.onChange`",
                "`api.widgets.register`",
                "Partly: `api.today.write`, where cards are, sticky notes and AI widgets; what PolyKit's own cards show is PolyKit's",
                "`api.widgets.addUpNextAction`"
              ],
              [
                "Tasks page",
                "`api.tasks.onChange`",
                "Partly: `api.tasks.create`, adds tasks; the page takes no sections, filters or badges",
                "No: the task list itself is PolyKit's",
                "`api.tasks.addAction`"
              ],
              [
                "Calendar page",
                "Partly: `api.calendar.events`, imported files and fetched feeds; not what the page is showing",
                "`api.calendar.addLayer`",
                "No: PolyKit's own layers are not replaced",
                "`api.calendar.refresh`"
              ],
              [
                "Addon Hub tabs",
                "`api.hub.addTab`",
                "`api.hub.addTab`",
                "No: tabs belong to the addon that registered them",
                "`api.hub.show`"
              ],
              [
                "Study Hub",
                "Partly: `api.study.onSession`, practice and exam sessions, not what is open",
                "`api.study.registerQuestionType`",
                "`api.study.extendType`",
                "`api.content.addAction`"
              ],
              [
                "Note editor",
                "`api.notes.onChange`",
                "`api.content.addBlock`",
                "`api.editor.addExtension`",
                "`api.editor.addSuggestion`"
              ],
              [
                "AI Integration page and MCP tools",
                "Not yet",
                "`opts.registerTool`",
                "No: PolyKit's own tools keep their rules (by explicit id, read-only timetable)",
                "`opts.polykit.call`"
              ],
              [
                "Settings",
                "`api.settings.onShow`",
                "`api.settings.addSection`",
                "Partly: `api.preferences.write`, the person's own choices (theme, shortcuts, study, reminders, pages); what belongs to one computer stays theirs",
                "`api.settings.reveal`"
              ],
              [
                "Help",
                "Not yet",
                "`api.help.addPages`",
                "`api.help.addSections`",
                "`api.help.registerShowcase`"
              ],
              [
                "Addon Store",
                "`api.addons.onChange`",
                "No: what the store shows comes from repositories, so an addon is listed by publishing it in one",
                "No: the store belongs to the person; an addon that changed it could hide other addons",
                "`api.addons.get`"
              ]
            ]
          ]
        ]
      },
      {
        "id": "actions",
        "title": "Everything else",
        "blocks": [
          [
            "table",
            [
              "",
              "See it and hear of changes",
              "Add to it",
              "Change it",
              "Act on it"
            ],
            [
              [
                "Go to an item",
                "Not yet",
                "`api.views.add`",
                "No: PolyKit's pages are not replaced",
                "`api.views.show`"
              ],
              [
                "Right-click and More menus",
                "Not yet",
                "`api.content.addAction`",
                "No: built-in entries stay",
                "`api.content.addAction`"
              ],
              [
                "Keyboard shortcuts",
                "`api.shortcuts.onChange`",
                "`api.shortcuts.on`",
                "No: the person chooses the keys",
                "No: only the person presses keys"
              ],
              [
                "Top bar and overlays",
                "Partly: `api.stage.isOpen`, whether a stage is open",
                "`api.topbar.addButton`",
                "No: built-in buttons stay",
                "`api.overlays.add`"
              ],
              [
                "Spotlight search",
                "Not yet",
                "`api.spotlight.addProvider`",
                "No: built-in results stay",
                "`api.spotlight.open`"
              ],
              [
                "Import files",
                "No: an addon sees only the file the person picks for its own importer",
                "`api.content.addImporter`",
                "No: PolyKit's own formats are not replaced",
                "No: no double-click file associations for addon types: the OS setting belongs to PolyKit"
              ],
              [
                "Export and print",
                "No: PolyKit's own exports cannot be watched",
                "`api.content.addExporter`",
                "`api.study.extendType`",
                "Not yet"
              ],
              [
                "polykit:// links",
                "`api.links.handle`",
                "`api.links.handle`",
                "No: polykit://open links are PolyKit's",
                "`api.navigate.open`"
              ],
              [
                "Backups",
                "No: backups can hold passwords and tokens",
                "`api.backup.create`",
                "`api.backup.stage`",
                "No: only the person applies a restore"
              ],
              [
                "Notifications",
                "Not yet",
                "`api.notify`",
                "No: the person's notification settings win",
                "`api.notify`"
              ],
              [
                "Start, quit and sign-out",
                "Partly: `api.app.on`, window scripts only, ready and quit; no sleep, online or sign-in events",
                "Partly: `api.onSignOut`, runs on Clear All Credentials or provider sign-out",
                "No: an addon cannot stop PolyKit closing",
                "No: PolyKit decides when it starts and stops"
              ],
              [
                "Kip",
                "`api.kip.progress`",
                "`api.kip.addCosmetics`",
                "`api.kip.addChoice`",
                "Partly: `api.kip.say`, on his Today card only"
              ],
              [
                "Other addons",
                "Partly: `api.sharedData.read`, what another addon shared; there are no change events",
                "Not yet",
                "No: there is no hook for it, though addons share one process and one window, so install only addons you trust",
                "Not yet"
              ]
            ]
          ]
        ]
      },
      {
        "id": "later",
        "title": "Not possible yet",
        "blocks": [
          [
            "list",
            [
              "Third-party addon repositories inside PolyKit",
              "Replaceable providers (review scheduler, Kip art, floating window)",
              "Persistent editor nodes and live collaborative editing",
              "Sleep, online, theme, window and sign-in events in the background process",
              "Replacing the selected text from a selection action",
              "Badges on task, note, deck and course rows",
              "Additional tabs and actions on exams, question banks, files and multiple selection",
              "Reading and setting when a card is due",
              "Alerts scheduled for later, and alerts that do something when clicked",
              "Updates for addons installed from a file or another repository, and dependencies between addons",
              "Other languages and right-to-left layout"
            ]
          ]
        ]
      },
      {
        "id": "compatibility",
        "title": "Compatibility",
        "blocks": [
          [
            "p",
            "A **stable** member is not removed and keeps its signature: an addon written for it keeps working. Each member says which PolyKit added it, so set `\"polykit\": \">=…\"` in addon.json to the newest one you use; `pkaddon check` tells you."
          ],
          [
            "list",
            [
              "A member marked **unstable** can change in any release. Guard it, and expect to update.",
              "A **deprecated** member still works. The API reference names what to use instead."
            ]
          ]
        ]
      },
      {
        "id": "request",
        "title": "Asking for a hook",
        "blocks": [
          [
            "p",
            "If a row says \"Not yet\", or your idea has no row, [ask for a hook](https://github.com/AL-Sayed1/polykit/issues/new?template=addon-hook-request.yml). Describe the general moment or place and three unrelated addons that would use it."
          ]
        ]
      }
    ]
  }]);
})(typeof window !== 'undefined' ? window : globalThis);

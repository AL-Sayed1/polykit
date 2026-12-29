# Friction log (as a stranger, guide and skill only)
Written against the code before branch `addon-freedom`. That branch fixed: plain keys with `when`, the starter calendar's
day, `layout` in ViewDef, alert clicks, pop-ups beside a word or button (`api.ui.popover`, `at`, `element`), `api.app.on`
in the check, sound/canvas/selection/forms in the test tool, `ui.sheet`'s types, accounts that are no course site, the two
toolbars, `addSource`'s rules, hourly sync, and two addons with the same id. The addons here already use the new calls.
Kind: STOP (cannot), HACK (reached around), GUESS (guide silent), WRONG (guide/tool wrong), FINE
## Daily Habits
- STOP single-letter keys on my own page are refused, even with `when` (N for new).
- WRONG scaffold `calendar` part makes days with toISOString().slice(0,10): a day early east of London (all of Bahrain), and people copy it.
- WRONG ViewDef type has no `layout`; the guide names layout: 'full' in one sentence only.
- STOP a notification cannot do anything when clicked (open my page). Listed as "not possible yet".
- STOP alert at a time: own 30 s timer in main; if PolyKit sleeps/quit it is late. Listed.
- GUESS the person's week start: not in the API; asked the browser's locale, which can disagree with PolyKit's own setting.
- GUESS 12/24 h clock and language: not in the API.
- STOP no "habits for today" section on the Tasks page, though that is where people look for things to do.
- STOP calendar item click can open my page but not that day (no run / no arg).
- GUESS view badge: I must look my own badge up in PolyKit's sidebar by id and set text and class by hand (guide says so).
- STOP no event for a new day; polled.
- WRONG harness: form.elements is undefined there, so good browser code fails its test; the smoke test never submits forms.
## قاموس (Arabic dictionary)
- HACK pop-up beside a word: nothing in the API sits beside something (only sheets that cover the page). Own layer, own placing, own Escape, own click-outside, own z-index guess (9000).
- HACK the selection action gives text but not where it is; read window.getSelection() myself (may be gone by then).
- STOP selection action works in notes only; not in the document reader, cards or coursework text. A shortcut that reads the page's selection stands in for it.
- STOP Spotlight results must be there at once, so an addon whose data is in its main module can only answer for the next letter. Obsidian/VS Code/Raycast all allow a promise.
- GUESS is right-to-left alright? "Other languages and right-to-left layout: not possible yet", yet nothing says what an addon in Arabic should do. No fonts for Arabic among PolyKit's; the addon's font list is a guess.
- GUESS main module's own Escape order: my Escape also reaches PolyKit.
## Quiet Room (sound)
- HACK a panel under my own top bar button: the handle gives no element, so I looked it up by its label in PolyKit's page. Same missing pop-up as قاموس.
- STOP keys that work outside PolyKit (play/pause while in another app): only Kip's are global; an addon can't ask for one except by api.electron.globalShortcut, which nobody sees in Settings.
- STOP Kip's own tape and my sound play over each other; no way to know another sound is on or that mine should give way.
- STOP no `loading/closing to tray` news in the window except on a stage.
- GUESS where a small panel's style (z-index, shadow, radius) comes from.
- WRONG check refuses api.app.on (PK028 'removed in 3.0.3') although the reference and the coverage page offer it. An addon that uses it can never be released through the Action.
- (api.app.on taken out to get on)
## Makerspace Booking (own server)
- GUESS three ways to alert: api.notify with a category, api.notifier.addSource, own timer. addSource takes no category, so the switch I declared for these alerts may not count; how often it asks is not said; its context (thresholdsHours) is about deadlines.
- STOP book from the Calendar: a layer shows items but gets no click on an empty hour, no drag, no menu, and Open can't go to that booking.
- GUESS api.accounts: the text speaks of LMS sign-ins and the sidebar's name; unclear whether a library card would become "the account" of PolyKit.
- STOP news of sleep, wake, online/offline: my live connection notices only by failing. (Listed.)
- STOP choose what is packed: server/ went into the .pkaddon; only fixed folders are left out.
- HACK no word that my page is on screen when live news comes (redraws while hidden); kept no flag.
- FINE own network, secrets, sign-out, links, day grid page.
## Whiteboard
- HACK plain tool keys (P, B, E…) by an own keydown listener on the whole window, with own rules for "is somebody typing"; they appear nowhere in Settings or Help.
- STOP ask for a line of text: ui.confirm has no field; ui.sheet's answer is typed `unknown` and its buttons `any[]`, with no example.
- HACK theme change: canvas colours need repainting and nothing says the theme changed; watched <html> for any attribute.
- STOP own kind of thing: boards can't be opened by navigate.open, linked from a task or note, found under "recent", put in the trash for 30 days, exported from the Export menu or synced as single items. addExporter/addImporter: only 'deck' or 'note'.
- STOP insert into the note I am in: no "current note" or caret; I can only make a new note.
- GUESS addBlock's template gets no choice (which board?); the person sees "the id of a board".
- GUESS overlays.add returns a container with my markup; how to remove it (container.remove()) is not said.
- WRONG guide: "Use layout: 'full' on api.views.add"; the test tool: "api.views.add ignores the option layout"; the type leaves it out.
- WRONG harness has no canvas, AudioContext, getSelection: three of five addons so far "fail" for good code. The release Action runs this test, so a sound, drawing or word-lookup addon can't be released at all.
## Crew Board (group project, works with Whiteboard)
- STOP a badge on the Tasks page (whose card it is); only a button. Listed.
- STOP two ways to act on a task: api.tasks.addAction (button) and api.content.addAction on 'task' (menu); one gets the task, the other only ids. Unclear which to use.
- HACK a form in a sheet again: own overlay, dim, focus, Escape, z-index (third addon to do so).
- STOP choose a folder or file from the page: api.electron.dialog in the main module works but isn't tied to PolyKit's window.
- STOP people: PolyKit has no idea of "me" to offer; asked the name myself (fine).
- FINE capabilities.when with Whiteboard, ext on tasks, onChange with origin, updates with revisions.
- GUESS a capability can be taken back (other addon removed): `when` says it came, never that it went.
## Seen in the real app
- WRONG BIG: with the makerspace's account registered, Today says "Sign in to see your courses. Your courses, deadlines, files and quizzes show up here once you do. [Connect Makerspace]", and the sidebar account card says "Makerspace not connected". Every account is taken for a learning platform.
## Read in the code
- WRONG three of the seven "surfaces" an addon can put buttons on are drawn nowhere: tasks.toolbar, dashboard.toolbar, course.header.actions. addAction accepts them and nothing shows, with no word.
- WRONG notifier.addSource: its id has to be one of the manifest's notifications (else the addon doesn't start), which the reference doesn't say. It is asked every 15 to 45 minutes, so "15 minutes before" is missed most of the time.
- WRONG "sync hooks run about hourly": only when an account is signed in or a timetable is there. A stranger's addon without either is never asked again after the start.
- WRONG two addons whose page or card has the same id: the second addon doesn't start at all (its whole start is rolled back). pkaddon only warns.
- Undocumented view options (layout, standalone, workspaceTab, role).
- documents.open takes only an http(s) address of a "course file": an addon with its own PDF can't use the reader.

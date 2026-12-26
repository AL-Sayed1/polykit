# Microsoft Store listing (English, United States)

What Partner Center holds, field by field. Change it here first, then paste it there. The pictures are made with
`node scripts/screenshots/capture.js` (`POLYKIT_SHOTS_LAYOUT=default` for Today as a new student
gets it, `POLYKIT_SHOTS_ADDONS=../polykit-moodle-addon` for the Moodle picture).

Store rules worth remembering: no other product's name in the search terms, no prices or "best" claims, features up to
200 characters, captions up to 200, 7 search terms.

## Short description

Student planner and study app that works with Moodle and Canvas LMS through free addons. Class timetable, homework and exam deadlines, notes that turn into flashcards, spaced repetition and a Pomodoro timer. Works offline, with your data on your computer.

## Description

Your whole semester, in one warm workspace: a student planner, a flashcard and notes app, and a desktop client for Moodle and Canvas LMS.

PolyKit is a study app for students at any school, college or university. It keeps your class timetable, homework, exams, courses, notes, flashcards and focus timer together, so you can stop jumping between tabs. There is no account to make, and it works offline.

MOODLE AND CANVAS LMS, ON YOUR DESKTOP
Add the free Moodle addon or the free Canvas LMS addon, sign in to your school's own site, and get:
• Courses, assignments, quizzes, grades, announcements and messages in one place.
• Deadlines on your calendar and your Today page, by themselves.
• Course files kept offline, with search inside your slides and PDFs.
• Quizzes pulled into Study Hub, to practise again before the exam.
• Assignments handed in from PolyKit, only after you review and confirm.

PLAN YOUR DAY
• See your next class, your timetable and what is due the moment you open it.
• Add homework, tasks and exams with due dates, priorities and courses.
• Put classes, deadlines and your Google or Outlook calendar feed on one calendar.
• Arrange the Today page your way: drag, resize, add or remove widgets.

TAKE NOTES THAT QUIZ YOU BACK
• Write notes in notebooks with tables, math, callouts, pictures and checklists.
• Turn any line into a flashcard while you type. Change the note and the card follows.
• Open lecture slides and PDFs beside your page, highlight them, and quote a passage with a link back to the exact spot.
• Go back to an earlier version of a page whenever you need to.

REVISE AND REMEMBER
• Study with spaced repetition: PolyKit brings each card back when you are about to forget it.
• Use 14 question types, from flashcards and multiple choice to matching and ordering.
• Sit a timed practice exam, and give a deck priority when its exam is close.
• See your streak, your daily goal and the exams coming up.

FOCUS, THEN REST
• Run a Pomodoro timer for 15, 25 or 50 minutes, or set your own cycle.
• Meet Kip, a tiny CRT companion who keeps you company, levels up as you study and can sit on your desktop.

MAKE IT YOURS WITH FREE ADDONS
• Import and export Anki decks (.apkg).
• Add questions for chemistry, graphs, maps, logic circuits and programming.
• Play a short game on the breaks you earn.
• Build your own addon with the guide in Help.
Addons are optional. They come from PolyKit's own project on GitHub, and are downloaded only when you choose to install one.

BRING YOUR OWN AI ASSISTANT, IF YOU WANT ONE
• Connect an assistant you already use through MCP, and ask it for a daily briefing or a study deck from your notes. PolyKit has no AI of its own, and you can switch the connection off.

PRIVATE BY DESIGN
• Your notes, decks and tasks are files on your own computer.
• No ads, no analytics, no tracking.
• PolyKit is free and open source (GPL-3.0). Read the code, or report a problem, at github.com/AL-Sayed1/polykit.

PolyKit is an independent student project. It is not made by, endorsed by or connected to Moodle, Canvas or Anki. Moodle is a registered trademark of Moodle Pty Ltd, and Canvas is a trademark of Instructure, Inc.

## What's new in this version

(blank for the first submission)

## Product features

- Moodle client with the free addon: courses, assignments, quizzes, grades, files and messages
- Canvas LMS client with the free addon: courses, modules, assignments, grades, files and inbox
- Class timetable with a countdown to your next class
- Homework, task and exam planner with due dates and priorities
- Notebooks with tables, math, pictures, callouts and checklists
- Flashcards made straight from your notes
- Spaced repetition and a daily review
- 14 question types and a timed exam mode
- PDF and slide reader beside your notes, with highlights
- One calendar for classes, deadlines and calendar feeds
- Pomodoro focus timer with your own cycles
- A Today page you arrange yourself with widgets
- Search everything with one shortcut
- Kip, a study companion who levels up with you
- Free addons: Anki deck import and export, subject question packs, break games, your own themes, and more!
- Works offline, with no account, ads or analytics

## Search terms

1. student planner app
2. study app
3. flashcards
4. class timetable organizer
5. LMS client
6. note taking
7. pomodoro timer

## Screenshots and captions

1. `screenshot-1-today.png`: Open PolyKit and see your day: your next class, your timetable and what is due.
2. `screenshot-2-moodle.png`: Your Moodle courses, files and deadlines, with the free Moodle addon.
3. `screenshot-3-notebooks.png`: Write notes with math, tables and callouts. Any line can become a flashcard.
4. `screenshot-4-flashcards.png`: Revise with spaced repetition and 14 question types.
5. `screenshot-5-calendar.png`: Classes, deadlines and tasks on one calendar.
6. `screenshot-6-study-overview.png`: Know what to study today, and which exam comes next.
7. `screenshot-7-tasks.png`: Homework and exams with priorities, courses and due dates.
8. `screenshot-8-kip-pomodoro.png`: Focus with the Pomodoro timer while Kip keeps you company.
9. `screenshot-9-customize.png`: Make Today yours: drag, resize and add widgets.
10. `screenshot-10-ai-mcp.png`: Connect the AI assistant you already use, if you want one.

## Trailer

Title: See PolyKit in action

## Copyright, license, developer

- Copyright: © AL-Sayed1 and PolyKit contributors
- Additional license terms: GNU General Public License v3.0 only. https://github.com/AL-Sayed1/polykit/blob/main/LICENSE
- Developed by: AL-Sayed1

## Submission options

**Why the app needs `runFullTrust`** (up to 500 characters):

PolyKit is a desktop app built with Electron and packaged as MSIX, so it runs as a normal full-trust desktop process (Windows.FullTrustApplication). It uses this only for ordinary desktop features: saving notes, decks and settings as files in the user's own folder, a tray icon, reminders, an optional companion window, opening files the user picks, and a local connection on 127.0.0.1 for an AI assistant the user chooses. It needs no administrator rights and installs no drivers or services.

**Notes for certification:**

No account or sign-in is needed. Open PolyKit and every page works at once, offline.

What to try: Tasks > Add Task; Study Hub > Notebooks > New Page; Study Hub > Decks > New Deck; the timer button at the top right starts a Pomodoro round.

Updates: this package never updates itself. The updater used by our website's installer is switched off when the app runs from the Store, and Settings > General points to the Microsoft Store instead.

Closing the window keeps PolyKit in the notification area so timers and reminders still work. To quit fully, right-click the tray icon and choose Quit. This can be turned off in Settings.

Starting with Windows is off by default (a declared startup task the user turns on in Windows Settings).

Addons: Settings > Addons lists free, optional, open-source addons from the PolyKit project, for example to connect a school's Moodle or Canvas site. Nothing is downloaded until the user picks one and confirms. The app is complete without them. They are free, and nothing is sold in the app.

AI: PolyKit contains no generative AI and contacts no AI service. The AI Integration page offers a local connection (MCP on 127.0.0.1, protected by a token) that a user can add to an assistant they already have.

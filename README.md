<div align="center">

<img src="assets/icon.png" alt="PolyKit logo" width="96" height="96" />

# PolyKit

### Your whole semester, in one warm workspace.

Classes, deadlines, notes, revision, LMS addons and a tiny CRT companion called Kip.<br />
A free, open-source desktop app for students at any school, college or university.

[![Latest Release](https://img.shields.io/github/v/release/AL-Sayed1/polykit?style=for-the-badge&color=D9872F&label=version)](https://github.com/AL-Sayed1/polykit/releases/latest)
![Windows, macOS and Linux](https://img.shields.io/badge/Windows%20%C2%B7%20macOS%20%C2%B7%20Linux-supported-315E51?style=for-the-badge)
![GPL-3.0-only License](https://img.shields.io/badge/license-GPL--3.0--only-7A6E65?style=for-the-badge)

<a href="https://al-sayed1.github.io/polykit/store.html"><img src="https://get.microsoft.com/images/en-us%20dark.svg" alt="Get PolyKit from the Microsoft Store" width="220" /></a>

**[macOS, Linux and the Windows installer](https://github.com/AL-Sayed1/polykit/releases/latest)**

<img src="images/today.png" alt="The Today page with the week's class timetable, Kip's desk, the day hour by hour, quick tasks and an exam countdown" width="920" />

<sub>Every screenshot here shows a made-up student and sample data.</sub>

### 🎬 See PolyKit in action

https://github.com/user-attachments/assets/ae890236-1041-4a64-90c5-e457251c9cea

<sub>A guided tour of PolyKit, with Kip showing the way. Music: "Lofi Gaming" by Zephiramusic (Pixabay).</sub>

</div>

## 🚀 Install

**Windows:** [**get PolyKit from the Microsoft Store**](https://al-sayed1.github.io/polykit/store.html). It installs without a warning and the Store keeps it up to date.

**macOS:** get `PolyKit-<version>-macOS-arm64.dmg` from [**Releases**](https://github.com/AL-Sayed1/polykit/releases/latest). It is for Macs with Apple Silicon (M1 or newer) and macOS 13 or newer.

**Linux:** each release also has an x64 `.AppImage` and `.tar.gz`. Make the AppImage executable (`chmod +x`) and open it. The Linux build is less tested than Windows and macOS.

**Older Intel Macs:** there is no ready-made download yet, but PolyKit can be built for them. See **For developers** at the bottom of this page for the build commands.

**Why your computer warns you about a download from here:** Windows and macOS trust apps whose developer pays for a signing certificate, and Apple also scans (“notarizes”) those apps. PolyKit is a free student project with neither. So macOS says **Apple could not verify “PolyKit” is free of malware**: Apple has not checked it, not that it found anything. The code is all here to inspect. Download only from this repository.

### Windows, without the Store

1. Download `PolyKit-<version>-Windows-x64-Setup.exe` from [**Releases**](https://github.com/AL-Sayed1/polykit/releases/latest) and run it. If your browser holds the download, choose **Keep**.
2. On **Windows protected your PC**, click **More info → Run anyway**.

### macOS

1. Open the `.dmg` and drag **PolyKit** into **Applications**.
2. Open PolyKit once. When the warning appears, click **Done** (not Move to Trash).
3. Go to **System Settings → Privacy & Security**, scroll down to **Security** and click **Open Anyway**.
4. Confirm with your password or Touch ID, then click **Open Anyway** again. You only do this once: later versions install themselves when you press **Restart to Update**.

When PolyKit opens, look around right away — notes, decks and tasks work offline. With no LMS addon installed, a gentle prompt on **Today** and in **Settings → Accounts** opens the Addon Store on its course addons, where you can install **Moodle** or **Canvas LMS**.

## ✨ Highlights

See every release note in [**What's new**](https://al-sayed1.github.io/polykit/whats-new.html) or on [**GitHub Releases**](https://github.com/AL-Sayed1/polykit/releases).

- 🌍 **LMS-agnostic via addons.** Connect **Moodle** or **Canvas LMS** (and other LMS platforms) through official addons, under **Courses** in the Addon Store.
- 🗓️ **Your own class timetable:** set it up once in **Settings**, and it shows on Today, the calendar and Kip.
- 🧩 **Addon Store:** campus features, themes, question types and AI tools, one press away and without a restart. Add other people's addon repositories by their link.
- 📖 **A developer guide** for building addons, at the end of **Help**.

## 🧩 Build your own Today page

Today is a **bento board**: every card is a widget you can drag, resize, add or remove, and it keeps exactly the size you give it. Press **Customize**, pick from the widget shelf, and arrange your week your way.

<div align="center">
<img src="images/today-schedule.png" alt="Today scrolled to the Week Ahead card with classes, tasks and an exam, beside the focus timer, Quick Review and Study Hub" width="920" />
<p><b>The week ahead, a focus timer and a quick review,</b> right on Today.</p>

<img src="images/today-edit.png" alt="Today in edit mode with removable cards and the widget shelf open" width="920" />
<p><b>Customize:</b> month calendar, announcements, course links, sticky notes and more.</p>
</div>

Want something that isn't on the shelf? A connected AI assistant can build a widget for you. It runs in a sandbox and waits for your approval first.

## 📓 Notes that quiz you back

Write `front :: back` or `{{answer}}` and the line becomes a flashcard that stays in step with your note. Add math, tables, callouts, pictures and Arabic text, attach lecture slides to the page, and export it all as a PDF or a shareable `.polynote` file.

<div align="center">
<img src="images/notebooks.png" alt="A notebook page with a callout, flashcard lines, math, a table and a checklist" width="920" />
</div>

Look something up with **find and replace**, and go back to how a page was with **page history**: PolyKit keeps earlier versions as you write, and always right before an AI assistant changes anything.

### Your slides, beside your notes

<div align="center">
<img src="images/pdf-reader.png" alt="A PDF open beside a notebook page, with a highlighted passage quoted in the note" width="920" />
</div>

Open any PDF, Word or PowerPoint file next to the page you are writing. Highlight it, write on it, capture figures, and put a passage in your note with a link that leads back to the exact spot. Scanned handouts become selectable and searchable, right on your computer.

Had a thought in the middle of something else? Send it to today's journal:

- **Windows:** `Ctrl+Shift+J`
- **macOS:** `⌘⇧J`

Every shortcut can be changed under **Settings → Keyboard Shortcuts**, including ones that work while you are in another app.

## 🧠 Revise the smart way

<table>
<tr>
<td width="50%" valign="top">
<img src="images/study-overview.png" alt="Study Hub overview with today's review, a streak and an exam radar" />
<p><b>Know what to study today.</b> Your due cards, your streak and the exams and quizzes coming up, each with a Study button.</p>
</td>
<td width="50%" valign="top">
<img src="images/decks.png" alt="A study deck in exam priority showing a flashcard" />
<p><b>14 question types.</b> Flashcards, multiple choice, matching, drag and drop and more (addons add others, such as CodeRunner), with spaced repetition that tightens up before an exam.</p>
</td>
</tr>
</table>

Bring in quizzes via LMS addons, sit a timed **Exam Mode** with flags and attempt history, or **Export PDF** to revise on paper, with the answer key at the end.

## 🎓 All your coursework, close by

<table>
<tr>
<td width="50%" valign="top">
<img src="images/moodle.png" alt="A Moodle course with its lecturer, files and a Keep Offline button" />
<p><b>Moodle without the tab pile.</b> Courses, assignments, quizzes, grades, announcements and messages. Press <b>Keep Offline</b> beside a course title to save its files and search inside them.</p>
</td>
<td width="50%" valign="top">
<img src="images/calendar.png" alt="A month calendar with classes, deadlines and tasks" />
<p><b>One calendar for everything.</b> Classes, coursework deadlines, your tasks, and your Google or Outlook calendar.</p>
</td>
</tr>
</table>

## 🧩 Addons

PolyKit stays small and LMS-agnostic. Addons bring your LMS (such as Moodle or Canvas) and campus needs: a timetable synced from your student portal, attendance and grades, single sign-on, new pages, Today widgets, Spotlight results, links and AI tools.

1. Open the **Addon Store** with **Addons** at the bottom of the sidebar or from search, and press **Get**. Most addons start right away, without a restart. A `.pkaddon` file works too: double-click it.
2. Official addons update by themselves. The store shows what is new, and removes or switches off what you no longer need.
3. Anyone can make addons and share them from a GitHub repository: paste its link under **Repositories**, and its addons and their updates come to your store. [How to make one](https://al-sayed1.github.io/polykit/docs/addon-guide.html).

For **Canvas LMS**, generate an access token in Canvas under **Account → Settings → Approved Integrations → + New Access Token** and paste it into the Canvas sign-in screen (which includes a **How to get a token** button opening an illustrated step-by-step guide inside Help).

Install addons only from people you trust: an addon runs with the same access as PolyKit. Start PolyKit with `POLYKIT_ADDONS=off` to skip every addon once.

Want a game for your breaks? [Kip's Break Arcade](https://github.com/AL-Sayed1/polykit-kip-arcade) is the official addon with five short CRT games: [download kip-arcade.pkaddon](https://github.com/AL-Sayed1/polykit-kip-arcade/releases/latest/download/kip-arcade.pkaddon).

Want to build one? The full guide is at the end of **Help**, under **Build addons**.

## ✅ Never lose track

<table>
<tr>
<td width="50%" valign="top">
<img src="images/tasks.png" alt="The task list with priorities, courses and due dates" />
<p><b>Tasks and exams</b> with priorities, courses and linked study decks.</p>
</td>
<td width="50%" valign="top">
<img src="images/spotlight.png" alt="Spotlight search finding a task, assignments and a file" />
<p><b>Spotlight finds it:</b> <code>Ctrl+K</code> on Windows, <code>⌘K</code> on macOS. Type <code>+task</code> to add a task, or <code>+note</code> to jot into today's journal.</p>
</td>
</tr>
</table>

## 🍅 Focus, then rest

<table>
<tr>
<td width="50%" align="center" valign="top">
<img src="images/pomodoro.png" alt="The Pomodoro dial during a focus round" width="320" />
<p><b>Pomodoro on your Today page.</b> 15, 25 or 50 minutes in one click, or your own cycle. Every round you finish earns Kip XP.</p>
</td>
<td width="50%" align="center" valign="top">
<img src="images/kip-desktop.png" alt="Desktop Kip with his round menu of shortcuts" width="360" />
<p><b>Kip comes with you.</b> Drag Kip onto your desktop for quick tasks, notes, timers and search. Kip levels up as you study, and keeps a few surprises.</p>
</td>
</tr>
</table>

Closing the window keeps PolyKit running, so timers and reminders still reach you. You can turn this off in **Settings**.

## 🤖 Bring your AI assistant

Connect Claude, Gemini, Antigravity, VS Code or any other MCP client and ask for a daily briefing, or a study deck made from this week's slides.

- LMS integrations are **read-only** for assistants unless you confirm a submission yourself.
- An assistant can create new notes and decks, but opens one of yours only when you give it that ID.

<div align="center">
<img src="images/ai-mcp.png" alt="The AI Integration page with the local bridge, client choices and ready-made prompts" width="920" />
</div>

## 🧭 Stuck? Help is built in

<div align="center">
<img src="images/help.png" alt="Help and Guide" width="920" />
</div>

## 🔒 Your data stays yours

- Your settings, notes and decks are stored on your computer. PolyKit has no ads and no analytics.
- Nothing is submitted to any LMS unless you review and confirm it.

## 🛠️ Under the hood

<details>
<summary>For developers</summary>

Requires Node.js 22.12 or newer and npm. Build each desktop installer on its target operating system.

```bash
git clone https://github.com/AL-Sayed1/polykit.git
cd polykit
npm install
npm start
```

Tests:

```bash
npm test
node tests/e2e/run.js --tier=all
```

Build an installer (run `npm install` first; files are written to `dist/`):

```bash
npm run build:win         # Windows installer (.exe), on Windows
npm run build:mac         # macOS DMG and ZIP for this Mac's chip, on a Mac
npm run build:mac:intel   # macOS DMG and ZIP for Intel Macs, on a Mac
npm run build:linux       # Linux AppImage and .tar.gz (x64), on Linux
```

Building on a Mac also needs the Xcode Command Line Tools (`xcode-select --install`), which compile the small file that keeps desktop Kip from pulling you into PolyKit.

On an Intel Mac, `npm run build:mac` already makes an Intel build. Builds are not notarized or signed with a paid certificate, so macOS and Windows will show the warnings described in [Install](#-install).

**Sign Mac builds with one stable certificate (free, do it once).** Without it each Mac build gets a new ad-hoc signature, so after an update macOS asks for your Keychain password as soon as an addon needs a password it saved ("PolyKit wants to use your confidential information stored in ... Safe Storage"). On the Mac you build on, run:

```bash
bash scripts/mac-signing-setup.sh
```

It creates a self-signed "PolyKit Self-Signed" certificate in your login keychain, trusts it for code signing (macOS asks for your login password once), and saves a backup in `~/PolyKit-signing`. From then on `npm run build:mac` signs with it, and falls back to ad-hoc signing on a Mac without it. So that GitHub's release builds use the same certificate, add the backup as two repository secrets:

```bash
base64 -i ~/PolyKit-signing/polykit-signing.p12 | gh secret set MAC_SIGNING_P12_BASE64 -R <owner>/polykit
gh secret set MAC_SIGNING_P12_PASSWORD -R <owner>/polykit --body "$(cat ~/PolyKit-signing/p12-password.txt)"
```

The first version signed this way asks one last time; choose **Always Allow**. Later versions signed with the same certificate don't ask. PolyKit also updates itself only to an app signed with the same certificate, so keep the backup safe: with a new one, everybody has to install by hand once more. This does not remove Gatekeeper's "could not verify" warning, which needs a paid Apple certificate.

Screenshots (fictional data, written to `images/`):

```bash
node scripts/screenshots/capture.js
```

The addon developer guide is in the app under **Help → Build addons**.

</details>

## 💬 Feedback

Found a bug or have an idea? Open an [issue](https://github.com/AL-Sayed1/polykit/issues/new/choose).

## 📄 License

PolyKit is free and open-source software, licensed under the [GNU General Public License v3.0](LICENSE) (`GPL-3.0-only`).

PolyKit is a student-made toolkit. Moodle is a registered trademark of Moodle Pty Ltd; PolyKit is not affiliated with or endorsed by Moodle.

**AI-assisted development:** PolyKit was built with the help of AI coding assistants. It is provided as is, without warranty.

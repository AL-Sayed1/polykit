# Contributing to PolyKit

Thanks for helping make PolyKit better for students everywhere. Bug reports, ideas, addons and code are all welcome.

## Report a bug or ask for a feature

Open an [issue](https://github.com/AL-Sayed1/polykit/issues/new/choose) and pick the form that fits. Mention your PolyKit version (Settings shows it) and your system. Leave out your Moodle address, passwords and anything else private.

## Build an addon instead

Most campus features belong in an addon, so the core app stays useful for every Moodle school. You don't need to change PolyKit to:

- add a page, a Today card, a Settings section or Help pages
- sign in to your school's portal or single sign-on
- pull your timetable or grades from another system
- add themes, shortcuts, calendar layers or new question types

The full guide is in the app under **Help → Build addons**. With an AI assistant, **Settings → Addons → Build your own** sets it up for you, no coding needed.

## Work on PolyKit itself

You need Node.js 20 or newer.

```bash
git clone https://github.com/AL-Sayed1/polykit.git
cd polykit
npm install
npm start
```

Before you open a pull request:

```bash
npm test                         # unit tests
xvfb-run -a node tests/e2e/run.js --tier=all   # app tests (drop xvfb-run on Windows and macOS)
```

Keep each pull request to one change, and add or update a test for it. Write any text people see in plain, friendly words, the way the rest of the app talks.

## Good first contributions

- Make dates and times read naturally in more languages and regions.
- Add a Today card, such as a simple countdown or a habit tracker.
- Share an addon for your school in a repository of your own and tell us about it in an issue.
- Improve Help pages that felt unclear when you first used PolyKit.
- Try the Linux build and report anything that looks wrong.

## Code of conduct

Be kind and patient. Everyone here is a student or helping students.

By contributing, you agree that your work is licensed under the project's [GPL-3.0-only license](LICENSE).

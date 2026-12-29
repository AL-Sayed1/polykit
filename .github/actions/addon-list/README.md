# PolyKit addon list

Keeps an `addons.json` in your repository, the list PolyKit reads to show and install your addons. You never edit it.

Each addon is a folder with an `addon.json` (the repository itself, or folders directly inside it). People add your repository to PolyKit's Addon Store by its link.

An optional `listing.json` beside `addon.json` is the addon's page in the store. None of it is packed, so it can change without a new version:

```json
{
  "category": "Question types",
  "tags": ["Geography", "Maps"],
  "summary": "One line about the addon.",
  "description": ["A paragraph.", "Another one."],
  "pictures": [{ "file": "store/1.webp", "caption": "What this picture shows" }]
}
```

The category is one of Courses, Study tools, Question types, Themes and Miscellaneous; anything more exact is a tag. Pictures are PNG, JPEG or WebP, up to 8 of up to 1 MB, best at 16:10.

Add `.github/workflows/addons.yml`:

```yaml
name: Addons
on:
  push:
    branches: [main]
  pull_request:
  workflow_dispatch:
permissions:
  contents: write
concurrency:
  group: addons-${{ github.ref }}
jobs:
  addons:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: AL-Sayed1/polykit/.github/actions/addon-list@main
```

- **Pull requests:** every addon is checked, tested and packed. A changed addon whose `version` was not raised fails (editing a README or other top-level `.md` file needs no new version).
- **Pushes to main:** each new version is released as `<id>-v<version>` with `<id>.pkaddon`, and `addons.json` is updated.
- Release notes are read from `.github/release-notes/<id>-v<version>.md` or `v<version>.md`, when there, and shown in the store as what is new.
- `node-version` picks the Node.js the tests run on (22 unless you set it). Use 24 for an addon that needs PolyKit 4.2 or newer and what its Node.js can do.
- `build` runs a command first, if your addons need a build step. Locked dependencies need no build step: an addon with a `package-lock.json` and no `node_modules` gets `npm ci` before its tests run.

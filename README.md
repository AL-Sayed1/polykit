# PolyKit website

This branch is the PolyKit website, served by GitHub Pages at https://al-sayed1.github.io/polykit/.

- `index.html`: the home page
- `docs/`: PolyKit Docs, the same pages as Help inside the app, with the app's live demos
- `whats-new.html`: the release notes of every release
- `assets/app/`: PolyKit's own stylesheets, fonts, Kip's art and demo scripts, copied from the app
- `assets/site.css`, `assets/site.js`, `assets/home.js`, `assets/docs.js`: the website's own styles and scripts
- `assets/media/polykit-trailer.mp4`: the trailer, 1080p

## Rebuild after a release

The docs, the app files and What's new are built from the app's source. With the app checked out next to this branch:

```sh
cd tools
npm install
POLYKIT_SRC=../path/to/polykit node build.mjs
```

The hand-written pages are in `tools/content/`. The build fills in the version, the download links and the release notes.

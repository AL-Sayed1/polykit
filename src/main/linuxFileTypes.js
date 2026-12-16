'use strict';

// Linux file managers learn file types from the user's shared-mime-info and desktop files. An AppImage or
// a tar.gz installs neither, so on Linux PolyKit adds them itself, for the current user only, under
// ~/.local/share: the four PolyKit types with their icons, and a hidden launcher that opens them.
// It runs once per version and install place, and any failure is ignored: the app works without it.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const { TYPES } = require('./openFiles');

const ASSETS = path.join(__dirname, '..', '..', 'assets');
const DESKTOP_ID = 'polykit-files.desktop';
const iconName = (mime) => mime.replace('/', '-');

function mimeXml() {
  const types = TYPES.map((t) => [
    `  <mime-type type="${t.mime}">`,
    `    <comment>${t.name}</comment>`,
    `    <icon name="${iconName(t.mime)}"/>`,
    `    <glob pattern="*${t.ext}"/>`,
    t.kind === 'deck' ? '    <glob pattern="*.polydeck.json" weight="60"/>' : null,
    '  </mime-type>',
  ].filter(Boolean).join('\n'));
  return `<?xml version="1.0" encoding="UTF-8"?>\n<mime-info xmlns="http://www.freedesktop.org/standards/shared-mime-info">\n${types.join('\n')}\n</mime-info>\n`;
}

function desktopEntry(exec) {
  const quoted = `"${exec.replace(/(["`$\\])/g, '\\$1')}"`;
  return [
    '[Desktop Entry]',
    'Type=Application',
    'Name=PolyKit',
    'Comment=Open PolyKit addons, decks, notebooks and widgets',
    `Exec=${quoted} %U`,
    'Icon=polykit',
    'Terminal=false',
    'NoDisplay=true',
    `MimeType=${[TYPES[0].mime, 'x-scheme-handler/polykit', ...TYPES.slice(1).map((t) => t.mime)].join(';')};`,
    '',
  ].join('\n');
}

function writeIfChanged(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  try {
    if (Buffer.compare(fs.readFileSync(file), Buffer.from(data)) === 0) return;
  } catch { /* new file */ }
  fs.writeFileSync(file, data);
}

const run = (cmd, args) => new Promise((resolve) => {
  execFile(cmd, args, { timeout: 15000 }, () => resolve());
});

// Each .pkaddon shows its own logo: a freedesktop thumbnailer runs PolyKit as plain Node on a copy of the drawing code
// kept in the user's data folder (an AppImage's own folder moves on every start).
function thumbnailerEntry(exec, script) {
  const quote = (v) => `"${v.replace(/(["`$\\])/g, '\\$1')}"`;
  const mime = TYPES.find((t) => t.kind === 'addon').mime;
  return ['[Thumbnailer Entry]', `Exec=env ELECTRON_RUN_AS_NODE=1 ${quote(exec)} ${quote(script)} %i %o %s`, `MimeType=${mime};`, ''].join('\n');
}

/**
 * Register the PolyKit file types for this user. `exec` is the program a double-click should start.
 * Returns the files written, for tests; pass `{ dataHome, skipCommands }` to keep it away from the real home.
 */
async function registerLinuxFileTypes({ exec, version, stampFile, dataHome, skipCommands = false } = {}) {
  const home = dataHome || process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share');
  // The launcher's text is part of the stamp, so a rebuilt release with a changed entry is registered again.
  const stamp = JSON.stringify({ exec, version, home, types: TYPES.map((t) => t.ext), entry: desktopEntry(exec) });
  if (stampFile) {
    try { if (fs.readFileSync(stampFile, 'utf8') === stamp) return []; } catch { /* first run */ }
  }
  const written = [];
  const put = (rel, data) => { const f = path.join(home, rel); writeIfChanged(f, data); written.push(f); };

  put('mime/packages/polykit.xml', mimeXml());
  for (const t of TYPES) {
    const png = fs.readFileSync(path.join(ASSETS, 'filetypes', `${t.ext.slice(1)}.png`));
    put(`icons/hicolor/512x512/mimetypes/${iconName(t.mime)}.png`, png);
  }
  put('icons/hicolor/512x512/apps/polykit.png', fs.readFileSync(path.join(ASSETS, 'icon.png')));
  put(`applications/${DESKTOP_ID}`, desktopEntry(exec));
  put('polykit/thumbnailer/thumbnailCli.js', fs.readFileSync(path.join(__dirname, 'thumbnailCli.js')));
  put('polykit/thumbnailer/pkaddonIcon.js', fs.readFileSync(path.join(__dirname, '..', 'services', 'pkaddonIcon.js')));
  for (const name of ['pkaddon-frame.png', 'pkaddon-frame.json']) put(`polykit/thumbnailer/${name}`, fs.readFileSync(path.join(ASSETS, 'filetypes', name)));
  put('thumbnailers/polykit-pkaddon.thumbnailer', thumbnailerEntry(exec, path.join(home, 'polykit', 'thumbnailer', 'thumbnailCli.js')));

  if (!skipCommands) {
    await run('update-mime-database', [path.join(home, 'mime')]);
    await run('update-desktop-database', [path.join(home, 'applications')]);
    await run('gtk-update-icon-cache', ['-f', '-t', path.join(home, 'icons', 'hicolor')]);
    for (const t of TYPES) await run('xdg-mime', ['default', DESKTOP_ID, t.mime]);
    await run('xdg-mime', ['default', DESKTOP_ID, 'x-scheme-handler/polykit']);
  }
  if (stampFile) writeIfChanged(stampFile, stamp);
  return written;
}

module.exports = { registerLinuxFileTypes, mimeXml, desktopEntry, thumbnailerEntry };

'use strict';

// Compiles the .pkaddon thumbnail handler (thumbs/PkaddonThumbnail.cs) with the same csc.exe as the installer. The
// DLL carries the version in its name, so an update never has to overwrite one that Explorer still holds open.
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..', '..');
const SOURCE = path.join(__dirname, '..', 'thumbs', 'PkaddonThumbnail.cs');

const thumbnailDllName = (version) => `PkaddonThumbnail-${version}.dll`;

function thumbnailCscArgs({ outPath, fxDir }) {
  return [
    '/nologo',
    '/target:library',
    '/platform:x64',
    '/optimize+',
    `/out:${outPath}`,
    `/resource:${path.join(ROOT, 'assets', 'filetypes', 'pkaddon-frame.png')},polykit.frame.png`,
    `/resource:${path.join(ROOT, 'assets', 'filetypes', 'pkaddon-frame.json')},polykit.frame.json`,
    ...['System', 'System.Core', 'System.Drawing', 'System.Web.Extensions'].map((n) => `/reference:${path.join(fxDir, `${n}.dll`)}`),
    SOURCE,
  ];
}

module.exports = { SOURCE, thumbnailDllName, thumbnailCscArgs };

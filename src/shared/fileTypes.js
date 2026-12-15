'use strict';

// PolyKit's own file types, as the running app knows them: which files a double-click hands to PolyKit and
// what opening each one does. This lives here, not in package.json, because the installed app never sees
// package.json's build section (electron-builder leaves it out of the packaged app). The installers register
// the same types from build.fileAssociations in package.json, and a test keeps the two lists the same.
const FILE_TYPES = Object.freeze([
  Object.freeze({ ext: 'pkaddon', kind: 'addon', name: 'PolyKit Addon', mime: 'application/x-polykit-addon', maxBytes: 20 * 1024 * 1024 }),
  Object.freeze({ ext: 'polydeck', kind: 'deck', name: 'PolyKit Deck', mime: 'application/x-polykit-deck', maxBytes: 32 * 1024 * 1024 }),
  Object.freeze({ ext: 'polynote', kind: 'notebook', name: 'PolyKit Notebook', mime: 'application/x-polykit-notebook', maxBytes: 200 * 1024 * 1024 }),
  Object.freeze({ ext: 'pkwidget', kind: 'widget', name: 'PolyKit Widget', mime: 'application/x-polykit-widget', maxBytes: 1024 * 1024 }),
]);

module.exports = { FILE_TYPES };

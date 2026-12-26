'use strict';

// The file dialogs, opening where the person last picked something. Since Electron 43 a dialog without a `defaultPath`
// starts in Downloads every time, and the system no longer remembers the folder for it.
const path = require('path');

function createFileDialogs(dialog) {
  if (!dialog) return dialog;
  let lastFolder = '';

  // Works with (options) and (window, options), like Electron's own.
  async function open(...args) {
    const at = Math.max(0, args.length - 1);
    const options = args[at] || {};
    if (lastFolder && !options.defaultPath) args[at] = { ...options, defaultPath: lastFolder };
    const result = await dialog.showOpenDialog(...args);
    const picked = result?.canceled ? '' : result?.filePaths?.[0];
    if (picked) lastFolder = path.dirname(picked);
    return result;
  }

  return Object.create(dialog, { showOpenDialog: { value: open, enumerable: true } });
}

module.exports = { createFileDialogs };

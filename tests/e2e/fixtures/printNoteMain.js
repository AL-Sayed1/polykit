'use strict';

// Electron main script for T4-W09/W10: renders the JSON in argv[-2] with notePdf and writes argv[-1].
// POLYKIT_PRINT_KIND=deck prints a study deck instead of a note.
const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow } = require('electron');
app.commandLine.appendSwitch('use-mock-keychain'); // never the real keychain
const { createNotePdf, createDeckPdf } = require('../../../src/main/notePdf');

const [input, output] = process.argv.slice(-2);
app.setPath('userData', path.join(path.dirname(output), 'electron'));
app.on('window-all-closed', () => {});
app.whenReady().then(async () => {
  try {
    const create = process.env.POLYKIT_PRINT_KIND === 'deck' ? createDeckPdf : createNotePdf;
    const pdf = await create({ BrowserWindow })(JSON.parse(fs.readFileSync(input, 'utf8')));
    fs.writeFileSync(output, pdf);
    app.exit(0);
  } catch (err) {
    console.error(err);
    app.exit(1);
  }
});

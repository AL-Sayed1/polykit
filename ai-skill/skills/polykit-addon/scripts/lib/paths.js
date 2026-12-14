'use strict';

// Where things live: the skill, PolyKit's data folder, its addons folder and the dev-link files.
const path = require('path');
const { getUserDataDir } = require('./userDataDir');

const SKILL_DIR = path.resolve(__dirname, '..', '..');

let shortcutsMod = null;
/** PolyKit's own shortcut registry (vendored copy of src/shared/shortcuts.js). */
function shortcuts() {
  if (!shortcutsMod) shortcutsMod = require('./shared/shortcuts');
  return shortcutsMod;
}

/** PolyKit's data folder. POLYKIT_DATA_DIR overrides it (PolyKit reads the same variable). */
function userDataDir() {
  return getUserDataDir();
}

const addonsDir = () => path.join(userDataDir(), 'addons');
const devFile = () => path.join(addonsDir(), '.dev.json');
const reloadFile = () => path.join(addonsDir(), '.dev-reload');

module.exports = { SKILL_DIR, shortcuts, userDataDir, addonsDir, devFile, reloadFile };

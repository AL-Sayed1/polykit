'use strict';

// Loaded first by every test run (`npm test` preloads it; the E2E helpers require it). The run gets its own home
// and PolyKit data folder, so no test can read or change this computer's installed PolyKit, its tasks, addons,
// login items or AI tool settings, even one that forgets to pass a folder (I-7). Tests bring their own sample data.
const fs = require('fs');
const os = require('os');
const path = require('path');

if (!process.env.POLYKIT_TEST_HOME) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-test-home-'));
  Object.assign(process.env, {
    POLYKIT_TEST_HOME: home,
    HOME: home,
    CFFIXED_USER_HOME: home, // macOS system frameworks, which ignore HOME
    USERPROFILE: home,
    APPDATA: path.join(home, 'AppData', 'Roaming'),
    LOCALAPPDATA: path.join(home, 'AppData', 'Local'),
    XDG_CONFIG_HOME: path.join(home, '.config'),
    XDG_DATA_HOME: path.join(home, '.local', 'share'),
    POLYKIT_DATA_DIR: path.join(home, 'PolyKit'),
    POLYKIT_APP_ASAR: path.join(home, 'PolyKit.app.asar'), // the addon tool's look for an installed PolyKit
  });
  delete process.env.POLYKIT_CONFIG_PATH;
  for (const dir of [process.env.APPDATA, process.env.LOCALAPPDATA]) fs.mkdirSync(dir, { recursive: true });
  process.on('exit', () => {
    try {
      fs.rmSync(home, { recursive: true, force: true });
    } catch {
      // a process still closing keeps a file open; the system clears its temp folder
    }
  });
}

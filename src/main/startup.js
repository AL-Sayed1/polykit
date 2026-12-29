'use strict';

// How PolyKit was started, and what a restart should pass on.
const { linksFromArgv } = require('./deepLinks');
const { typeOf } = require('./openFiles');

const AT_LOGIN_FLAG = '--at-login';
const ADDONS_OFF_FLAG = '--addons-off';
const BACKGROUND_FLAG = '--background'; // the copy that quitting leaves on a Mac (background.js)
const QUIT_FLAG = '--quit'; // ends the PolyKit that is running, as Setup does before it replaces or removes it
const NEXT_FLAG = '--next='; // what that copy asks of the app it opens

/**
 * Command line for a restart: a restart is never a login start, safe mode lasts only when asked for again, and the
 * links, files and requests PolyKit was opened with were already dealt with.
 */
function relaunchArgs(argv = process.argv, { addonsOff = false } = {}) {
  const args = argv.slice(1).filter((a) => a !== AT_LOGIN_FLAG && a !== ADDONS_OFF_FLAG && a !== BACKGROUND_FLAG && !a.startsWith(NEXT_FLAG) && !typeOf(a) && !linksFromArgv([a]).length);
  return addonsOff ? [...args, ADDONS_OFF_FLAG] : args;
}

/**
 * Whether to start without showing the window: only for a login start, with the user's switch on and somewhere to
 * reopen PolyKit from. Never under the test harness.
 */
function shouldStartHidden({ config, argv = process.argv, loginItem = null, env = process.env, platform = process.platform } = {}) {
  if (env.POLYKIT_E2E === '1') return false;
  if (platform !== 'win32' && platform !== 'darwin') return false;
  if (!config?.start_hidden || !config.autostart || config.close_to_tray === false) return false;
  return argv.includes(AT_LOGIN_FLAG) || Boolean(platform === 'darwin' && loginItem?.wasOpenedAtLogin);
}

module.exports = { AT_LOGIN_FLAG, ADDONS_OFF_FLAG, BACKGROUND_FLAG, NEXT_FLAG, QUIT_FLAG, relaunchArgs, shouldStartHidden };

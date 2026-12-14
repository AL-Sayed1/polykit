'use strict';

// Where an action from a global key or the macOS menu goes. Kip's run here; Spotlight, quick note and quick task
// open in the floating panel when PolyKit is not in front; Pomodoro toggles quietly in the background when unfocused
// and opens its sheet when focused; the rest run in the main window.
const PANEL_MODES = Object.freeze({
  'nav.spotlight': 'spotlight',
  'notebook.quickCapture': 'note',
  'general.newTask': 'task',
});
const KIP_ACTIONS = Object.freeze({ 'kip.toggle': 'toggle', 'kip.menu': 'openMenu', 'kip.tuck': 'tuck' });

function createShortcutRouter({ kipPet, kipPanel, getMainWindow, focusMainWindow, withMainContents }) {
  function windowStatus() {
    const win = getMainWindow();
    const ready = Boolean(win && !win.isDestroyed?.() && win.webContents && !win.webContents.isLoading?.());
    const focused = ready && Boolean(win.isFocused?.() && win.isVisible?.());
    return { ready, focused };
  }

  return function runShortcut(id) {
    if (KIP_ACTIONS[id]) return kipPet[KIP_ACTIONS[id]]();
    const { ready, focused } = windowStatus();
    const mode = PANEL_MODES[id];
    // The system takes a global key before the panel's page can see it, so a second press closes it from here.
    if (mode && ready && !focused) return kipPanel.getMode() === mode ? kipPanel.close() : kipPanel.open(mode);
    // Starting or pausing the timer from another app must not pull the user out of the app they are in.
    if (id === 'study.pomodoro' && !focused) {
      withMainContents((contents) => contents.send('shortcuts:run', 'study.pomodoro:global'));
      return undefined;
    }
    if (!focused) focusMainWindow();
    withMainContents((contents) => contents.send('shortcuts:run', id));
    return undefined;
  };
}

module.exports = { createShortcutRouter, PANEL_MODES };

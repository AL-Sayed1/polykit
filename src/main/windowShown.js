'use strict';

// Whether the main window is on show, or minimized or closed to the tray. The page cannot tell by itself: with
// `backgroundThrottling: false` (so timers keep time) its document.hidden is never true.

/**
 * `hidden`: it starts hidden. `appHidden()`: the whole app is hidden (⌘H). `onChange(shown)`: it came or went.
 * macOS also says 'hide' for a window that others only cover, so a hide of our own goes through `hide()`.
 */
function watchShown(win, { hidden = false, appHidden = () => false, onChange } = {}) {
  let away = hidden;
  const shown = () => !away && !win.isMinimized() && !appHidden();
  let last = !hidden;
  const check = () => {
    if (win.isDestroyed()) return;
    const now = shown();
    if (now === last) return;
    last = now;
    onChange(now);
  };
  const back = () => {
    away = false;
    check();
  };
  for (const event of ['show', 'focus']) win.on(event, back);
  for (const event of ['hide', 'minimize', 'restore']) win.on(event, check);
  return {
    shown,
    hide() {
      away = true;
      win.hide();
      check();
    },
  };
}

module.exports = { watchShown };

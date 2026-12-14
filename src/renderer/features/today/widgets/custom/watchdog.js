// Declares a widget frame dead when it stops answering while it should be running.
(function attachPolyKitWidgetWatchdog(global) {
  'use strict';

  const TIMEOUT_MS = 5000;
  const TICK_MS = 1000;

  function createWatchdog({ timers, isVisible, ping, onDead, timeoutMs = TIMEOUT_MS, now = Date.now } = {}) {
    let last = now();
    let previousTick = now();
    let timer = null;

    function tick() {
      const t = now();
      // A long gap between our own ticks means this window was suspended, not the widget.
      if (!isVisible() || t - previousTick > timeoutMs) last = t;
      previousTick = t;
      if (t - last > timeoutMs) {
        stop();
        onDead();
        return;
      }
      ping?.();
    }

    function start() {
      stop();
      last = now();
      previousTick = last;
      timer = timers.setInterval(tick, TICK_MS);
    }

    function stop() {
      if (timer !== null) timers.clearInterval(timer);
      timer = null;
    }

    return { start, stop, tick, beat: () => { last = now(); } };
  }

  const api = { createWatchdog, TIMEOUT_MS };
  global.PolyKitWidgetWatchdog = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

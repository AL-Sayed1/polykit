'use strict';

// Tells the renderer when widget files change on disk (for example from the stdio MCP process).
const fs = require('fs');
const path = require('path');

function createDashboardWatch({ dataDir, notify, debounceMs = 300, log } = {}) {
  const dir = path.join(dataDir, 'dashboard', 'widgets');
  let watcher = null;
  let timer = null;

  function start() {
    if (watcher) return;
    try {
      fs.mkdirSync(dir, { recursive: true });
      watcher = fs.watch(dir, (_event, filename) => {
        if (filename && !String(filename).endsWith('.json')) return; // temp and lock files
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => notify({ type: 'widgets' }), debounceMs);
        timer.unref?.();
      });
      watcher.unref?.();
      watcher.on?.('error', () => stop());
    } catch (err) {
      log?.warn?.('dashboard', 'Could not watch widget folder', err);
    }
  }

  function stop() {
    if (timer) clearTimeout(timer);
    timer = null;
    watcher?.close();
    watcher = null;
  }

  return { start, stop };
}

module.exports = { createDashboardWatch };

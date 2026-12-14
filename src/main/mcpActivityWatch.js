'use strict';

// Watches the MCP activity notes (services/mcpActivity.js) and reports the ones written since the app started.
const fs = require('fs');
const { readActivity, FILE_NAME } = require('../services/mcpActivity');

function createMcpActivityWatch({ dataDir, onActivity, debounceMs = 500, log } = {}) {
  let watcher = null;
  let timer = null;
  let seen = 0;

  const latest = (events) => events.reduce((max, e) => Math.max(max, Number(e.seq) || 0), 0);

  /** Hands over the unseen notes: the newest, and how many came with it. */
  function check() {
    const events = readActivity(dataDir);
    const fresh = events.filter((e) => Number(e.seq) > seen);
    if (!fresh.length) return;
    seen = latest(events);
    const pick = (key) => fresh.map((e) => e[key]).filter(Boolean);
    onActivity({ ...fresh[fresh.length - 1], more: fresh.length - 1, opens: pick('open'), refs: [...new Set(pick('ref'))] });
  }

  function start() {
    if (watcher) return;
    seen = latest(readActivity(dataDir)); // old notes are not announced again
    try {
      fs.mkdirSync(dataDir, { recursive: true });
      watcher = fs.watch(dataDir, (_event, filename) => {
        if (filename && String(filename) !== FILE_NAME) return;
        if (timer) clearTimeout(timer);
        timer = setTimeout(check, debounceMs);
        timer.unref?.();
      });
      watcher.unref?.();
      watcher.on?.('error', () => stop());
    } catch (err) {
      log?.warn?.('mcpActivity', 'Could not watch for MCP activity', err);
    }
  }

  function stop() {
    if (timer) clearTimeout(timer);
    timer = null;
    watcher?.close();
    watcher = null;
  }

  return { start, stop, check };
}

module.exports = { createMcpActivityWatch };

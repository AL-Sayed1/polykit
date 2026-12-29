'use strict';

// A copy of the person's content (notes, decks, review history, tasks; no settings, sign-ins or addons), made as an
// ordinary .pkbackup that Settings → Import opens. Taken before each addon's first change of the day, in
// <data>/backups/auto/ (the newest 5 of each addon are kept), with Today and the timetable, and by api.backup.create().
const fs = require('fs');
const path = require('path');
const backups = require('../backupService');

// Everything the content API can change: Today is a folder, the timetable is in shared_data.json, Kip in companion.json.
const BEFORE_WRITE_ITEMS = [...backups.CONTENT_ITEMS, 'dashboard', 'shared_data.json', 'companion.json'];
// Everything of the person's but the addons themselves: settings, and what addons saved.
const WHOLE_ITEMS = backups.ITEMS.filter((item) => item !== 'addons');
const KEEP = 5;
const KEEP_WHOLE = 3;
const KEEP_UPDATES = 2;
// Everything an update could change. Card pictures and addons stay as they are, so they are left out.
const UPDATE_ITEMS = [...backups.FILES, 'notes', 'dashboard'];

function createContentSnapshot({ dataDir, appVersion = '', log = null, now = () => new Date() }) {
  const done = new Set();
  let queue = Promise.resolve();

  const write = async (file, items = backups.CONTENT_ITEMS, more = {}) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    await backups.exportBackup({ dataDir, file, appVersion, items, ...more });
  };

  function prune(dir, addonId) {
    const own = new RegExp(`^\\d{4}-\\d{2}-\\d{2}-before-${addonId}\\.pkbackup$`);
    const files = fs.readdirSync(dir).filter((n) => own.test(n)).sort().reverse();
    for (const name of files.slice(KEEP)) fs.rmSync(path.join(dir, name), { force: true });
  }

  /** Call before an addon changes anything. A failed snapshot is logged and never blocks the change. */
  function beforeWrite(addonId) {
    const day = backups.localDay(now());
    const key = `${day}:${addonId}`;
    if (done.has(key)) return queue;
    done.add(key);
    queue = queue.then(async () => {
      const dir = path.join(dataDir, 'backups', 'auto');
      const file = path.join(dir, `${day}-before-${addonId}.pkbackup`);
      if (fs.existsSync(file)) return;
      await write(file, BEFORE_WRITE_ITEMS);
      prune(dir, addonId);
    }).catch((err) => {
      done.delete(key); // try again at the next change
      log?.warn?.('addons', `Could not snapshot before ${addonId}'s change`, err?.message || err);
    });
    return queue;
  }

  const wholeFile = (addonId, id) => {
    if (!/^[0-9a-f]{12}$/.test(String(id))) throw new Error(`There is no backup "${id}"`);
    return path.join(dataDir, 'backups', 'addons', `${addonId}-${id}.pkbackup`);
  };
  /** A copy of everything, before an addon replaces much at once. The newest 3 of each addon are kept. */
  async function saveAll(addonId) {
    const id = Math.floor(now().getTime()).toString(16).padStart(12, '0');
    const file = wholeFile(addonId, id);
    await write(file, WHOLE_ITEMS, { stays: true });
    const dir = path.dirname(file);
    const own = fs.readdirSync(dir).filter((n) => n.startsWith(`${addonId}-`) && /^-[0-9a-f]{12}\.pkbackup$/.test(n.slice(addonId.length))).sort().reverse();
    for (const name of own.slice(KEEP_WHOLE)) fs.rmSync(path.join(dir, name), { force: true });
    return id;
  }

  return { beforeWrite, write, saveAll, wholeFile };
}

/**
 * A copy of settings, notes, decks, tasks and Today before PolyKit replaces itself, in <data>/backups/updates/ (the
 * newest 2 are kept). Like every backup without a password it holds no sign-ins. Throws when it cannot be written.
 */
async function snapshotBeforeUpdate({ dataDir, appVersion, now = () => new Date() }) {
  const dir = path.join(dataDir, 'backups', 'updates');
  fs.mkdirSync(dir, { recursive: true });
  const name = `${now().toISOString().slice(0, 19).replace(/:/g, '-')}-from-${appVersion}.pkbackup`;
  await backups.exportBackup({ dataDir, file: path.join(dir, name), appVersion, items: UPDATE_ITEMS });
  const old = fs.readdirSync(dir).filter((n) => /^\d{4}-.*-from-.*\.pkbackup$/.test(n)).sort().reverse().slice(KEEP_UPDATES);
  for (const file of old) fs.rmSync(path.join(dir, file), { force: true });
  return name;
}

module.exports = { WHOLE_ITEMS, createContentSnapshot, snapshotBeforeUpdate, KEEP };

// Keeps your tasks and a folder of JSON files in step, both ways: one file per task.
// It shows the content API (read, create, update, remove with revisions), the change log, and ext for remembering
// which file belongs to which task.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const FIELDS = ['title', 'notes', 'dueDate', 'dueTime', 'courseCode', 'priority', 'completed'];
const BLANK = { title: '', notes: '', dueDate: '', dueTime: '', courseCode: '', priority: 'normal', completed: false };

const content = (task) => Object.fromEntries(FIELDS.map((key) => [key, task[key] ?? BLANK[key]]));
const hashOf = (task) => crypto.createHash('sha1').update(JSON.stringify(content(task))).digest('hex');

let timer = null;

exports.activate = (api) => {
  const folder = () => api.settings.get().folder || path.join(api.dataDir, 'tasks');
  let queue = Promise.resolve();

  function readFolder(dir) {
    const files = new Map();
    for (const name of fs.readdirSync(dir)) {
      if (!name.endsWith('.json') || name.endsWith('.conflict.json')) continue;
      try {
        const data = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
        if (data && typeof data.title === 'string' && data.title.trim()) files.set(name, data);
      } catch {
        api.log.warn(`Skipped ${name}: it is not a task file`);
      }
    }
    return files;
  }

  const writeFile = (dir, name, task) => fs.writeFileSync(path.join(dir, name), `${JSON.stringify({ id: task.id, ...content(task) }, null, 2)}\n`);
  const keepCopy = (dir, name, data) => fs.writeFileSync(path.join(dir, name.replace(/\.json$/, '.conflict.json')), `${JSON.stringify(data, null, 2)}\n`);

  /**
   * Task ids changed since last time, or null when everything must be compared. This addon's own writes are in there
   * too; comparing the content with what was last written sorts those out.
   */
  function changedTasks(state) {
    if (!state.cursor) return null;
    const ids = new Set();
    try {
      let page = { cursor: state.cursor, more: true };
      while (page.more) {
        page = api.changes.since(page.cursor, { entities: ['task'] });
        for (const change of page.changes) ids.add(change.id);
      }
    } catch (err) {
      if (err.code !== 'CURSOR_EXPIRED') throw err;
      return null;
    }
    return ids;
  }

  async function pass() {
    const dir = folder();
    fs.mkdirSync(dir, { recursive: true });
    const state = api.data.readJson('state.json', null) || { cursor: null, folder: dir, files: {} };
    if (state.folder !== dir) Object.assign(state, { cursor: null, folder: dir, files: {} });
    // Taken before reading anything, so a change made during this pass is seen by the next one.
    const next = api.changes.cursor();
    const dirty = changedTasks(state);
    const files = readFolder(dir);
    const tasks = new Map(api.tasks.list().map((t) => [t.id, api.tasks.read(t.id)]));
    const done = { toFolder: 0, toPolyKit: 0, conflicts: 0 };

    // Tasks this folder already knows.
    for (const [id, known] of Object.entries(state.files)) {
      const task = tasks.get(id) || null;
      const file = files.get(known.name) || null;
      files.delete(known.name);
      tasks.delete(id);
      const fileChanged = file && hashOf(file) !== known.hash;
      const taskChanged = task && (!dirty || dirty.has(id)) && hashOf(task) !== known.hash;

      if (!task) {
        // Removed in PolyKit. An edit made to its file meanwhile is kept aside.
        if (fileChanged) { keepCopy(dir, known.name, file); done.conflicts += 1; }
        if (file) fs.rmSync(path.join(dir, known.name));
        delete state.files[id];
        done.toFolder += 1;
      } else if (!file) {
        // The file was removed. If the task changed too, the task wins and its file comes back.
        if (taskChanged) {
          writeFile(dir, known.name, task);
          state.files[id] = { name: known.name, hash: hashOf(task) };
          done.conflicts += 1;
        } else {
          await api.tasks.remove(id);
          delete state.files[id];
          done.toPolyKit += 1;
        }
      } else if (fileChanged && taskChanged && hashOf(file) !== hashOf(task)) {
        // Both changed: PolyKit's version stays, the file's is kept beside it.
        keepCopy(dir, known.name, file);
        writeFile(dir, known.name, task);
        state.files[id] = { name: known.name, hash: hashOf(task) };
        done.conflicts += 1;
      } else if (fileChanged) {
        try {
          const saved = await api.tasks.update(id, content({ ...task, ...file }), { expectedRevision: task.rev });
          writeFile(dir, known.name, saved);
          state.files[id] = { name: known.name, hash: hashOf(saved) };
          done.toPolyKit += 1;
        } catch (err) {
          if (err.code !== 'REVISION_CONFLICT') throw err; // changed this instant: the next pass decides
        }
      } else if (taskChanged) {
        writeFile(dir, known.name, task);
        state.files[id] = { name: known.name, hash: hashOf(task) };
        done.toFolder += 1;
      }
    }

    // New files become tasks. ext remembers the file name, so a lost state.json does not make doubles.
    const byFile = new Map([...tasks.values()].filter((t) => t.ext[api.id]?.file).map((t) => [t.ext[api.id].file, t]));
    for (const [name, file] of files) {
      let task = byFile.get(name) || tasks.get(file.id) || null;
      if (!task) {
        task = await api.tasks.create({ ...content(file), ext: { file: name } });
        done.toPolyKit += 1;
      }
      tasks.delete(task.id);
      writeFile(dir, name, task);
      state.files[task.id] = { name, hash: hashOf(task) };
    }

    // New tasks become files.
    for (const task of tasks.values()) {
      const name = `${task.id}.json`;
      writeFile(dir, name, task);
      state.files[task.id] = { name, hash: hashOf(task) };
      done.toFolder += 1;
    }

    state.cursor = next;
    api.data.writeJson('state.json', state);
    return done;
  }

  /** One pass at a time. */
  const sync = () => {
    const run = queue.then(pass);
    queue = run.catch((err) => api.log.error('Sync failed:', err.message));
    return run;
  };

  api.ipc.handle('sync', async () => ({ success: true, folder: folder(), ...(await sync()) }));
  api.ipc.handle('folder', () => ({ success: true, folder: folder() }));
  api.ipc.handle('chooseFolder', async () => {
    const picked = await api.electron.dialog.showOpenDialog({ title: 'Folder for task files', properties: ['openDirectory', 'createDirectory'] });
    if (picked.canceled || !picked.filePaths?.[0]) return { success: false };
    api.settings.set({ ...api.settings.get(), folder: picked.filePaths[0] });
    await sync();
    return { success: true, folder: folder() };
  });

  api.tasks.onChange(() => { sync().catch(() => {}); });
  timer = setInterval(() => sync().catch(() => {}), 10_000); // the folder's own changes
  timer.unref?.();
  sync().catch(() => {});
};

exports.deactivate = () => {
  clearInterval(timer);
};

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { loadAddon } = require(process.env.PKADDON_HARNESS);

test('tasks and files stay in step, both ways, and conflicts keep a copy', async () => {
  const h = await loadAddon(path.join(__dirname, '..'));
  try {
    const first = await h.invoke('sync');
    assert.ok(first.success, first.message);
    const dir = first.folder;
    const files = () => fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort();
    const read = (name) => JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
    const write = (name, data) => fs.writeFileSync(path.join(dir, name), JSON.stringify(data));
    const task = (title) => h.app.state.todos.find((t) => t.title === title);
    assert.strictEqual(files().length, h.app.state.todos.length);

    // A new file becomes a task; editing it changes the task.
    write('from-folder.json', { title: 'From the folder', dueDate: '2030-01-02' });
    await h.invoke('sync');
    assert.strictEqual(task('From the folder').dueDate, '2030-01-02');
    write('from-folder.json', { ...read('from-folder.json'), notes: 'edited in the folder' });
    await h.invoke('sync');
    assert.strictEqual(task('From the folder').notes, 'edited in the folder');

    // Both sides edited: PolyKit's stays, the file's is kept beside it.
    const id = task('From the folder').id;
    write('from-folder.json', { ...read('from-folder.json'), title: 'Folder title' });
    await h.app.api.tasks.update(id, { title: 'App title' }, { expectedRevision: task('From the folder').rev });
    await h.settle();
    await h.invoke('sync');
    assert.strictEqual(task('App title').id, id);
    assert.strictEqual(read('from-folder.json').title, 'App title');
    assert.strictEqual(read('from-folder.conflict.json').title, 'Folder title');

    // Removing the file removes the task.
    fs.rmSync(path.join(dir, 'from-folder.json'));
    await h.invoke('sync');
    assert.strictEqual(h.app.state.todos.some((t) => t.id === id), false);
    assert.deepStrictEqual(h.problems.filter((p) => p.level === 'error'), []);
  } finally {
    await h.close();
  }
});

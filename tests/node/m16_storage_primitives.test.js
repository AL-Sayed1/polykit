const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { writeJsonAtomic, readJsonStrict, StoreReadError } = require('../../src/services/storage/atomicJson');
const { StudyDeckStore } = require('../../src/services/studyDeckStore');
const { MoodleClient } = require('../../src/services/moodleClient');

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-m16-'));
}

test('writeJsonAtomic retries EPERM on rename and leaves no temp files', () => {
  const dir = tmpDir();
  const file = path.join(dir, 'a.json');
  const real = fs.renameSync;
  let failures = 0;
  fs.renameSync = (a, b) => {
    if (failures < 2) { failures += 1; const e = new Error('locked'); e.code = 'EPERM'; throw e; }
    return real(a, b);
  };
  try {
    writeJsonAtomic(file, { ok: 1 });
  } finally {
    fs.renameSync = real;
  }
  assert.equal(failures, 2);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { ok: 1 });
  assert.deepEqual(fs.readdirSync(dir), ['a.json']);
});

test('readJsonStrict returns fallback only for ENOENT and backs up corrupt files', () => {
  const dir = tmpDir();
  const file = path.join(dir, 'b.json');
  assert.equal(readJsonStrict(file, { fallback: 'none' }), 'none');
  fs.writeFileSync(file, '{ not json');
  assert.throws(() => readJsonStrict(file), (e) => e instanceof StoreReadError && e.backupPath.endsWith('b.json.bak'));
  assert.equal(fs.readFileSync(`${file}.bak`, 'utf8'), '{ not json');
});

test('writeJsonAtomic uses 0o600 on POSIX', { skip: process.platform === 'win32' }, () => {
  const file = path.join(tmpDir(), 'c.json');
  writeJsonAtomic(file, {});
  assert.equal(fs.statSync(file).mode & 0o777, 0o600);
});

test('StudyDeckStore refuses to overwrite a corrupt study_decks.json', () => {
  const dir = tmpDir();
  const store = new StudyDeckStore({ dataDir: dir });
  const file = path.join(dir, 'study_decks.json');
  fs.writeFileSync(file, '{"decks": [ truncated');
  assert.throws(() => store.createDeck({ title: 'New', cards: [] }), StoreReadError);
  assert.equal(fs.readFileSync(file, 'utf8'), '{"decks": [ truncated');
  assert.equal(fs.readFileSync(`${file}.bak`, 'utf8'), '{"decks": [ truncated');
});

test('moodle_cache.json never contains the raw token', async () => {
  const dir = tmpDir();
  const token = 'SECRETTOKEN1234567890';
  const client = new MoodleClient({ configPath: path.join(dir, 'config.json') });
  client.config.moodle = { base_url: 'https://moodle.test', token };
  client.cache.set('k', { ts: Date.now(), data: { fileurl: `https://x/pluginfile.php/1/f.pdf?token=${token}` } });
  client._persistDiskCache();
  const raw = fs.readFileSync(path.join(dir, 'moodle_cache.json'), 'utf8');
  assert.ok(!raw.includes(token));
  assert.match(raw, /"tokenHash":"[0-9a-f]{16}"/);
});

test('todoStore refuses to overwrite a corrupt todos.json and keeps a .bak', () => {
  const { createConfigStore } = require('../../src/services/configStore');
  const { createTodoStore } = require('../../src/services/todoStore');
  const dir = tmpDir();
  const store = createTodoStore({ configStore: createConfigStore({ dataDir: dir }) });
  const file = path.join(dir, 'todos.json');
  fs.writeFileSync(file, '{"todos": [');
  assert.throws(() => store.createTodo({ title: 'X' }), StoreReadError);
  assert.equal(fs.readFileSync(file, 'utf8'), '{"todos": [');
  assert.equal(fs.readFileSync(`${file}.bak`, 'utf8'), '{"todos": [');
});

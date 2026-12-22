'use strict';

// Stage N7: linked course materials — storage in frontmatter, the notebook:* channels and their limits.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-m52-'));
process.env.POLYKIT_DATA_DIR = TMP;
test.after(() => fs.rmSync(TMP, { recursive: true, force: true }));

const noteMaterials = require('../../src/shared/noteMaterials');
const { NotebookStore } = require('../../src/services/notebookStore');
const { readSourceGroup } = require('../shared/sourceTree');

const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');
const URL_BASE = 'https://moodle.example.test';
const FILE = `${URL_BASE}/webservice/pluginfile.php/12/mod_resource/content/1/week1.pdf`;
const moodleEntry = { kind: 'remote', provider: 'moodle', name: 'week1.pdf', fileurl: `${FILE}?forcedownload=1&token=SECRET`, courseId: 7, size: 12 };

const freshDir = () => fs.mkdtempSync(path.join(TMP, 'd-'));

test('entries are validated and Moodle links are stored without credentials', () => {
  const clean = noteMaterials.normalize(moodleEntry);
  assert.equal(clean.fileurl, `${FILE}?forcedownload=1`);
  assert.doesNotMatch(JSON.stringify(clean), /SECRET/);
  for (const bad of [
    { kind: 'remote', provider: 'moodle', name: 'x', fileurl: 'file:///etc/passwd' },
    { kind: 'moodle', name: 'x', fileurl: `${FILE}` },
    { kind: 'remote', provider: 'INVALID', name: 'x', fileurl: `${URL_BASE}/a.pdf` },
    { kind: 'attachment', ref: 'assets/../config.json', name: 'x' },
    { kind: 'attachment', ref: 'C:/secret.pdf', name: 'x' },
    { kind: 'url', ref: 'https://x' },
  ]) assert.throws(() => noteMaterials.normalize(bad), /Invalid material/, JSON.stringify(bad));
  assert.equal(noteMaterials.parseList([moodleEntry, moodleEntry, { kind: 'nope' }]).length, 1);
});

test('materials live in the note file, survive a restart and do not change the editor revision', () => {
  const dataDir = freshDir();
  const store = new NotebookStore({ dataDir });
  const book = store.createNode({ kind: 'notebook', title: 'Databases' });
  const page = store.createNode({ parentId: book.id, title: 'Joins', markdown: 'Body' });
  const { revision } = store.readPage({ id: page.id });
  store.addMaterials({ pageId: page.id }, [moodleEntry]);
  assert.equal(store.readPage({ id: page.id }).revision, revision);

  const reopened = new NotebookStore({ dataDir });
  assert.deepEqual(reopened.materials({ pageId: page.id }).map((m) => m.name), ['week1.pdf']);
  reopened.renameNode({ id: page.id, title: 'Joins 2' });
  reopened.moveNode({ id: page.id, parentId: null });
  assert.equal(reopened.materials({ pageId: page.id }).length, 1);
  reopened.removeMaterial({ pageId: page.id }, noteMaterials.keyOf(reopened.materials({ pageId: page.id })[0]));
  assert.deepEqual(reopened.materials({ pageId: page.id }), []);
  assert.equal(reopened.readPage({ id: page.id }).markdown, 'Body');
});

test('a journal day keeps materials, and promoting the whole day carries them to the page', () => {
  const dataDir = freshDir();
  const store = new NotebookStore({ dataDir, now: () => new Date(2026, 11, 11, 9, 0).getTime() });
  const date = store.today();
  store.addMaterials({ date }, [moodleEntry]);
  store.capture({ text: 'first' });
  assert.equal(new NotebookStore({ dataDir }).materials({ date }).length, 1);
  const page = store.promoteEntry({ date, title: 'Whole day' });
  assert.equal(store.materials({ pageId: page.id }).length, 1);
  assert.deepEqual(store.materials({ date }), []);
});

function ipc({ opened = [] } = {}) {
  const dataDir = freshDir();
  const notebookStore = new NotebookStore({ dataDir });
  const handlers = new Map();
  const fetched = [];
  const downloadManager = {
    readCacheDir: path.join(dataDir, 'read_cache'),
    async fetchToCache(_client, { fileurl, filename }) {
      fetched.push(fileurl);
      fs.mkdirSync(this.readCacheDir, { recursive: true });
      const localPath = path.join(this.readCacheDir, `cached${path.extname(filename)}`);
      fs.writeFileSync(localPath, PDF);
      return { localPath };
    },
  };
  const picked = [];
  const { createFileSources } = require('../../src/main/fileSources');
  const fileSources = createFileSources();
  fileSources.register('moodle-addon', {
    id: 'moodle',
    label: 'Moodle',
    allowedOrigin: () => URL_BASE,
    matchesUrl: (u) => u.includes('/pluginfile.php/'),
    buildDownloadRequest: (ref) => ({ url: ref.fileurl }),
    isAuthenticated: () => true,
    listCourses: async () => [{ id: 7, shortname: 'IT101' }, { id: 8, shortname: 'OLD100', is_active: false }],
    listCourseFiles: async (courseId) => [{ name: 'Week 1', modules: [{ files: [
      { filename: 'slides.pdf', fileurl: `${URL_BASE}/pluginfile.php/${courseId}/slides.pdf`, filesize: 3 },
      { filename: 'a web link', fileurl: 'https://example.test', type: 'url' },
    ] }] }],
  });
  // A second LMS that is installed but signed out is left alone.
  fileSources.register('other-addon', {
    id: 'other', label: 'Other', allowedOrigin: () => 'https://other.example', matchesUrl: () => false,
    buildDownloadRequest: (ref) => ({ url: ref.fileurl }), isAuthenticated: () => false,
    listCourses: async () => { throw new Error('asked while signed out'); },
  });
  require('../../src/main/ipc/notebook/materials').register({
    ipcMain: { handle: (channel, fn) => handlers.set(channel, fn) },
    app: { getPath: () => dataDir },
    dialog: { showOpenDialog: async () => ({ filePaths: picked }) },
    shell: { openPath: async (p) => (opened.push(['open', p]), ''), showItemInFolder: (p) => opened.push(['reveal', p]) },
    offlineVault: { rootDir: path.join(dataDir, 'offline_vault'), getFilesDir: () => path.join(dataDir, 'offline_vault', 'files'), findLocalFile: () => null },
    downloadManager,
    addonHost: { fileSources },
    notebookStore,
    getMainWindow: () => null,
  });
  const invoke = (channel, payload) => handlers.get(channel)({}, payload);
  return { dataDir, invoke, notebookStore, picked, fetched, opened };
}

test('attached and course files open from the note; foreign hosts and unknown keys are refused', async () => {
  const { dataDir, invoke, notebookStore, picked, fetched, opened } = ipc();
  const page = notebookStore.createNode({ title: 'P' });
  const target = { pageId: page.id };
  const source = path.join(dataDir, 'Week 1 slides.pdf');
  fs.writeFileSync(source, PDF);
  picked.push(source);

  const attached = await invoke('notebook:attachMaterial', { target });
  assert.equal(attached.success, true);
  const [local] = attached.materials;
  assert.equal(local.name, 'Week 1 slides.pdf');
  const preview = await invoke('notebook:openMaterial', { target, key: local.key, mode: 'preview' });
  assert.match(preview.previewUrl, /^polykit-asset:\/\/preview\//);
  await invoke('notebook:openMaterial', { target, key: local.key, mode: 'external' });
  assert.equal(path.basename(opened[0][1]), 'Week 1 slides.pdf');

  const linked = await invoke('notebook:linkMaterial', { target, add: [moodleEntry] });
  const course = linked.materials[1];
  assert.equal((await invoke('notebook:openMaterial', { target, key: course.key, mode: 'preview' })).success, true);
  assert.equal(fetched.length, 1);

  const foreign = await invoke('notebook:linkMaterial', { target, add: [{ ...moodleEntry, fileurl: 'https://evil.example/pluginfile.php/1/a.pdf', name: 'a.pdf' }] });
  const refused = await invoke('notebook:openMaterial', { target, key: foreign.materials[2].key, mode: 'preview' });
  assert.match(refused.message, /not on your connected Moodle site/);
  assert.equal(fetched.length, 1, 'the token never goes to another site');

  for (const payload of [
    { target, key: 'attachment:assets/../../config.json' },
    { target: { pageId: '../x' }, key: local.key },
    { target: { date: '2026-12-11/..' }, key: local.key },
  ]) assert.equal((await invoke('notebook:openMaterial', payload)).success, false);
  assert.equal((await invoke('notebook:linkMaterial', { target, add: [{ kind: 'attachment', ref: local.ref, name: 'x' }] })).success, false);
});

test('course files go through the DownloadManager only', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'main', 'ipc', 'notebook', 'materials.js'), 'utf8');
  assert.match(source, /downloadManager\.fetchToCache\(/);
  assert.doesNotMatch(source, /downloadFile\(/);
  assert.match(readSourceGroup('preload'), /notebook:openMaterial/);
});

test('the course file picker lists the courses and files of the connected LMS addons only', async () => {
  const { invoke } = ipc();
  const { courses } = await invoke('notebook:courses');
  assert.deepEqual(courses.map((c) => [c.provider, c.name, c.active]), [['moodle', 'IT101', true], ['moodle', 'OLD100', false]]);
  const { files } = await invoke('notebook:courseFiles', { provider: 'moodle', courseId: '7' });
  assert.deepEqual(files.map((f) => [f.kind, f.name, f.section, f.size]), [['remote', 'slides.pdf', 'Week 1', 3]]);
  assert.match((await invoke('notebook:courseFiles', { provider: 'other', courseId: '7' })).message, /no longer connected/);
});

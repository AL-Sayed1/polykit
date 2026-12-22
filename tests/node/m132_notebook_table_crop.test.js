'use strict';

// Tables changed by hovering their borders, and cropped pictures.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { target } = require('../../src/renderer/features/notebook/editor/table');
const { reshape } = require('../../src/renderer/features/notebook/editor/crop');

const GRID = { xs: [100, 200, 300], ys: [50, 80, 110] };

test('a border offers a new column or row there, and a cell offers its handles', () => {
  assert.deepEqual(target(GRID, 201, 65), { axis: 'column', index: 1 });
  assert.deepEqual(target(GRID, 298, 95), { axis: 'column', index: 2 });
  assert.deepEqual(target(GRID, 150, 81), { axis: 'row', index: 1 });
  assert.deepEqual(target(GRID, 150, 112), { axis: 'row', index: 2 });
  assert.deepEqual(target(GRID, 250, 95), { cell: { column: 1, row: 1 } });
  assert.deepEqual(target(GRID, 150, 35), { cell: { column: 0, row: 0 } }, 'the handles above the table stay reachable');
  assert.equal(target(GRID, 150, 160), null);
  assert.equal(target(GRID, 90, 40), null);
});

test('a crop frame is dragged by its sides or as a whole, and never leaves the picture', () => {
  const whole = { x: 0, y: 0, w: 1, h: 1 };
  const part = reshape(reshape(whole, 'se', -0.5, -0.25), 'w', 0.1, 0.4);
  assert.deepEqual(part, { x: 0.1, y: 0, w: 0.4, h: 0.75 });
  assert.deepEqual(reshape(part, 'move', 9, 9), { x: 0.6, y: 0.25, w: 0.4, h: 0.75 });
  const least = reshape(whole, 'nw', 5, 5, { w: 0.1, h: 0.2 });
  assert.deepEqual([least.w, least.h].map((n) => n.toFixed(2)), ['0.10', '0.20']);
});

test('a cropped picture remembers the whole one, and a shared notebook carries only the part that was kept', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-crop-'));
  try {
    const { NotebookStore } = require('../../src/services/notebookStore');
    const store = new NotebookStore({ dataDir: dir });
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
    const whole = store.attach({ buffer: png, mime: 'image/png' }).attachmentId;
    const handlers = {};
    const app = { getPath: () => dir };
    require('../../src/main/ipc/notebook/pages').register({
      app, ipcMain: { handle: (name, fn) => { handlers[name] = fn; } }, notebookStore: store, dataDir: dir, getMainWindow: () => null,
      offlineVault: { getFilesDir: () => null, rootDir: null }, downloadManager: {},
    });
    const call = (name, payload) => handlers[name](null, payload);
    const rect = { x: 0.1, y: 0, w: 0.5, h: 0.75 };
    const part = Buffer.concat([png, Buffer.from('part')]);
    const saved = call('notebook:attachData', { mime: 'image/png', bytes: new Uint8Array(part), crop: { from: whole, rect } });
    assert.equal(saved.success, true, saved.message);
    const { source } = call('notebook:cropSource', { attachmentId: saved.attachmentId });
    assert.deepEqual([source.attachmentId, source.rect], [whole, rect]);
    assert.match(source.url, /^polykit-asset:/);
    assert.equal(call('notebook:cropSource', { attachmentId: whole }).source, null);
    for (const crop of [{ from: whole, rect: { x: 0.6, y: 0, w: 0.5, h: 1 } }, { from: whole, rect: null }, { from: '../../config.json', rect }]) {
      assert.equal(call('notebook:attachData', { mime: 'image/png', bytes: new Uint8Array(part), crop }).success, false);
    }

    const node = store.createNode({ kind: 'page', title: 'P', markdown: `![p](${saved.ref})` });
    const { exportBundle, LIMITS } = require('../../src/services/notes/polynote');
    const { readZip } = require('../../src/services/storage/zip');
    const { StudyDeckStore } = require('../../src/services/studyDeckStore');
    const bundle = await exportBundle({ notebookStore: store, studyDeckStore: new StudyDeckStore({ dataDir: dir }), id: node.id });
    const names = [...readZip(bundle.buffer, LIMITS).keys()].join(' ');
    assert.ok(names.includes(saved.attachmentId), names);
    assert.ok(!names.includes(whole), 'what was cut away is not shared');
    fs.rmSync(store.attachmentPath(whole));
    assert.equal(call('notebook:cropSource', { attachmentId: saved.attachmentId }).source, null, 'without the whole picture it is cropped as it is');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the page can read only pictures of the notes', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-asset-'));
  try {
    const { NotebookStore } = require('../../src/services/notebookStore');
    const store = new NotebookStore({ dataDir: dir });
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
    const { attachmentId } = store.attach({ buffer: png, mime: 'image/png', filename: 'a.png' });
    const handlers = {};
    require('../../src/main/ipc/notebook/pages').register({ ipcMain: { handle: (name, fn) => { handlers[name] = fn; } }, notebookStore: store, dataDir: dir, getMainWindow: () => null });
    const ask = (id) => handlers['notebook:readAsset'](null, { attachmentId: id });
    const ok = ask(attachmentId);
    assert.deepEqual([ok.success, ok.mime, Buffer.from(ok.bytes).equals(png)], [true, 'image/png', true]);
    for (const bad of ['../../config.json', '..\\..\\config.json', 'x']) assert.equal(ask(bad).success, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

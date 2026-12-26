'use strict';

// Opening PolyKit at sign-in is off on a new computer and Today asks once. An older installation keeps what it had.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createConfigStore } = require('../../src/services/configStore');

function withFile(content, run) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-m144-'));
  const file = path.join(dir, 'config.json');
  try {
    if (content !== null) fs.writeFileSync(file, content);
    run(createConfigStore({ dataDir: dir, configPath: file, safeStorage: null }), () => JSON.parse(fs.readFileSync(file, 'utf8')));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
const both = (cfg) => [cfg.autostart, cfg.ask_autostart];

test('a new installation starts with it off and asks until there is an answer', () => {
  withFile(null, (store, onDisk) => {
    assert.deepStrictEqual(both(store.loadConfig()), [false, true]);
    store.saveConfig({ theme: 'dark' });
    assert.deepStrictEqual(both(onDisk()), [false, true], 'saving something else neither answers nor turns it on');
    store.saveConfig({ autostart: false });
    assert.deepStrictEqual(both(onDisk()), [false, false], '"No" is an answer too');
  });
  withFile(null, (store, onDisk) => {
    store.saveConfig({ autostart: true });
    assert.deepStrictEqual(both(onDisk()), [true, false]);
  });
});

test('an older installation is not asked and keeps opening at sign-in', () => {
  withFile(JSON.stringify({ theme: 'light' }), (store, onDisk) => {
    assert.deepStrictEqual(both(store.loadConfig()), [true, false], 'the setting was on by default when this file was written');
    store.saveConfig({ theme: 'dark' });
    assert.deepStrictEqual(both(onDisk()), [true, false]);
  });
  withFile(JSON.stringify({ theme: 'light', autostart: false }), (store) => {
    assert.deepStrictEqual(both(store.loadConfig()), [false, false]);
  });
});

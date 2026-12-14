'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const configStore = require('../../src/services/configStore');
const madeWith = require('../../src/shared/madeWith');

function store() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-pdf-credit-'));
  return configStore.createConfigStore({ dataDir: dir, safeStorage: null });
}

test('The PDF credit is on by default and can be turned off and on again', () => {
  const s = store();
  assert.equal(s.loadConfig().pdf_credit, true);
  s.saveConfig({ pdf_credit: false });
  assert.equal(s.loadConfig().pdf_credit, false);
  s.saveConfig({ theme: 'dark' });
  assert.equal(s.loadConfig().pdf_credit, false, 'saving another setting keeps it off');
  s.saveConfig({ pdf_credit: true });
  assert.equal(s.loadConfig().pdf_credit, true);
});

test('The credit line names PolyKit and points to its public page', () => {
  assert.equal(madeWith.TEXT, 'Made with PolyKit');
  assert.equal(madeWith.URL, 'https://github.com/AL-Sayed1/polykit');
  assert.equal(madeWith.LABEL, 'AL-Sayed1/polykit');
  assert.equal(typeof madeWith.creditElement, 'function');
});

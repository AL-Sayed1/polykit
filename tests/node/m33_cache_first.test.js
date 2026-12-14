'use strict';
// Saved portal data is shown first, however old, and refreshed afterwards.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-stale-'));
process.env.POLYKIT_DATA_DIR = tmp;
const { MoodleClient } = require('../../src/services/moodleClient');
const { readStale } = require('../../src/services/moodle/staleCache');

test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('an expired entry is served only inside readStale, which never calls out or rewrites it', async () => {
  const client = new MoodleClient();
  client._diskCacheLoaded = true;
  const old = Date.now() - 3 * 24 * 60 * 60 * 1000;
  client.cache.set('courses', { ts: old, data: [{ id: 1 }] });

  assert.equal(client._getCached('courses'), null, 'a normal read still treats it as expired');
  await readStale(async () => {
    await new Promise((r) => setImmediate(r));
    assert.deepEqual(client._getCached('courses'), [{ id: 1 }]);
    client._setCached('courses', []);
    client.config = { token: 'synthetic' };
    await assert.rejects(client.call('core_webservice_get_site_info'), /saved copy/);
  });
  assert.equal(client.cache.get('courses').ts, old);
  assert.deepEqual(client.cache.get('courses').data, [{ id: 1 }]);
});

'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { DownloadManager } = require('../../src/services/downloadManager');

test('download queue retries transient errors and gives up cleanly on persistent failures', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-bulk-'));
  const dlRoot = path.join(tmp, 'downloads');
  let flakyAttempt = 0;
  const queue = new DownloadManager({ dataDir: path.join(tmp, 'queue') });
  const run = async (client, names) => {
    const job = queue.startJob(
      client,
      names.map((name) => ({ fileurl: `https://example.test/${name}`, filename: name, destPath: path.join(dlRoot, 'queue', name) })),
      { delayMs: 0, baseBackoffMs: 0, maxRetries: 3 }
    );
    return queue.waitForJob(job.job_id, 20000);
  };
  try {
    const flaky = await run(
      {
        downloadFile: async (url, destPath) => {
          if (url.includes('flaky') && flakyAttempt < 2) {
            flakyAttempt++;
            throw new Error('Download failed HTTP 503');
          }
          fs.mkdirSync(path.dirname(destPath), { recursive: true });
          fs.writeFileSync(destPath, 'ok', 'utf8');
          return destPath;
        },
      },
      ['flaky.pdf', 'steady.pdf']
    );
    assert.equal(flaky.downloaded_count, 2);
    assert.ok(flaky.retries_used >= 2);

    const broken = await run({ downloadFile: async () => { throw new Error('Download failed HTTP 503'); } }, ['fail.pdf']);
    assert.match(String(broken.error || broken.failed[0]?.error), /HTTP 503/i);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

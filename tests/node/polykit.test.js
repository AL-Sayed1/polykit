'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { DeadlineNotifier } = require('../../src/services/notifier');
const { DownloadManager } = require('../../src/services/downloadManager');

test('DeadlineNotifier triggers once per threshold and skips submitted assignments', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-n-'));
  const nowSec = Date.now() / 1000;
  const fakeClient = {
    isAuthenticated: true,
    config: { notifier: { enabled: true, thresholds_hours: [48, 24, 6, 2] } },
    saveConfig() {},
    getAssignments: async () => [
      {
        id: 901,
        course_shortname: 'IT6011',
        name: 'Lab 5',
        duedate: Math.floor(nowSec + 4 * 3600),
        duedate_formatted: '2026-11-28 16:00',
        nosubmissions: false,
        submission_status: { status: 'new' },
      },
      {
        id: 902,
        course_shortname: 'IT6012',
        name: 'Already Done',
        duedate: Math.floor(nowSec + 2 * 3600),
        duedate_formatted: '2026-11-28 14:00',
        nosubmissions: false,
        submission_status: { status: 'submitted' },
      },
    ],
  };

  const fired = [];
  const notifier = new DeadlineNotifier(fakeClient, {
    statePath: path.join(tmp, 'state.json'),
    notifyFn: (t, b) => fired.push({ t, b }),
  });

  const first = await notifier.checkOnce(true);
  assert.equal(first.length, 1);
  assert.equal(first[0].key, '901:6');
  assert.equal(fired.length, 1);

  const second = await notifier.checkOnce(true);
  assert.equal(second.length, 0);
  fs.rmSync(tmp, { recursive: true, force: true });
});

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

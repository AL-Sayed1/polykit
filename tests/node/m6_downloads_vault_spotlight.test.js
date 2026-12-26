const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const configStore = require('../../src/services/configStore');
const { OfflineVault } = require('../../src/services/offlineVault');
const { DownloadManager, atomicCopyFile } = require('../../src/services/downloadManager');
const { startHttpServer } = require('../../src/mcp/mcpServer');

function makeTempDir(prefix = 'polykit-m6-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function parseMcpHttpBody(rawText, contentType = '') {
  if (contentType.includes('text/event-stream') || rawText.includes('event: message')) {
    const dataLine = rawText
      .split(/\r?\n/)
      .find((line) => line.startsWith('data:'));
    if (dataLine) {
      return JSON.parse(dataLine.slice(5).trim());
    }
  }
  return JSON.parse(rawText);
}

test('DownloadManager enforces global concurrency cap, throttles on failure, deduplicates in-flight URLs, and cleans stale .part files', async () => {
  const tmp = makeTempDir();
  try {
    const readCacheDir = path.join(tmp, 'read_cache');
    fs.mkdirSync(readCacheDir, { recursive: true });
    const stalePart = path.join(readCacheDir, 'abandoned.pptx.part-99999');
    fs.writeFileSync(stalePart, 'partial', 'utf8');

    const dm = new DownloadManager({
      dataDir: tmp,
      maxConcurrent: 2,
      minSpacingMs: 5,
    });
    assert.equal(fs.existsSync(stalePart), false, 'Constructor must clean up stale .part-* files');

    let inFlightNow = 0;
    let maxObservedConcurrency = 0;
    let totalNetworkCalls = 0;
    let shouldFailNext = false;

    const mockClient = {
      async downloadFile(fileUrl, destPath) {
        totalNetworkCalls += 1;
        inFlightNow += 1;
        if (inFlightNow > maxObservedConcurrency) maxObservedConcurrency = inFlightNow;
        await new Promise((r) => setTimeout(r, 35));
        try {
          if (shouldFailNext) {
            shouldFailNext = false;
            const err = new Error('HTTP 503 Service Unavailable');
            err.code = 'ETIMEDOUT';
            throw err;
          }
          fs.mkdirSync(path.dirname(destPath), { recursive: true });
          fs.writeFileSync(destPath, `content-for:${fileUrl}`, 'utf8');
          return destPath;
        } finally {
          inFlightNow -= 1;
        }
      },
    };

    // Two concurrent fetches for the SAME URL must deduplicate into 1 network request
    const [dupA, dupB] = await Promise.all([
      dm.fetchToCache(mockClient, {
        fileurl: 'https://moodle.example/pluginfile.php/10/mod_resource/content/1/slides.txt?forcedownload=1',
        filename: 'slides.txt',
      }),
      dm.fetchToCache(mockClient, {
        fileurl: 'https://moodle.example/pluginfile.php/10/mod_resource/content/1/slides.txt?token=xyz',
        filename: 'slides.txt',
      }),
    ]);
    assert.equal(totalNetworkCalls, 1, 'In-flight URL dedup must coalesce concurrent fetches');
    assert.equal(dupA.localPath, dupB.localPath);

    // 4 distinct URLs must never exceed maxConcurrent=2
    const distinctCalls = [1, 2, 3, 4].map((n) =>
      dm.fetchToCache(mockClient, {
        fileurl: `https://moodle.example/pluginfile.php/${n}/mod_resource/content/1/f${n}.txt`,
        filename: `f${n}.txt`,
      })
    );
    await Promise.all(distinctCalls);
    assert.ok(maxObservedConcurrency <= 2, `Observed concurrency ${maxObservedConcurrency} exceeded limit 2`);

    // Transient error triggers single-lane throttling (max concurrency 1)
    shouldFailNext = true;
    await assert.rejects(() =>
      dm.downloadToPath(mockClient, 'https://moodle.example/fail.txt', path.join(tmp, 'fail.txt'))
    );
    assert.equal(dm._effectiveLimit(), 1, 'Transient download error must throttle effective concurrency to 1');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('DownloadManager shares files across OfflineVault and read_cache with zero Moodle requests', async () => {
  const tmp = makeTempDir();
  try {
    const vault = new OfflineVault({ dataDir: tmp });
    const vaultFile = path.join(tmp, 'offline_vault', '77', 'Week03_Notes.txt');
    fs.mkdirSync(path.dirname(vaultFile), { recursive: true });
    fs.writeFileSync(vaultFile, 'Database Normalization and BCNF rules explanation.', 'utf8');
    vault.indexLocalBuffer(
      {
        courseId: 77,
        courseShortname: 'IT7001',
        section: 'Week 3',
        moduleName: 'Week 3 Lecture',
        filename: 'Week03_Notes.txt',
        localPath: vaultFile,
        fileurl: 'https://moodle.example/pluginfile.php/7701/mod_resource/content/2/Week03_Notes.txt',
        timemodified: 1700000100,
        filesize: fs.statSync(vaultFile).size,
        mimetype: 'text/plain',
      },
      fs.readFileSync(vaultFile)
    );

    const dm = new DownloadManager({ dataDir: tmp, offlineVault: vault, minSpacingMs: 0 });
    let networkCalls = 0;
    const neverCalledClient = {
      async downloadFile() {
        networkCalls += 1;
        throw new Error('Should not have hit network');
      },
    };

    // 1. Offline vault hit serves fetchToCache (read_material path) without network
    const hit = await dm.fetchToCache(neverCalledClient, {
      fileurl: 'https://moodle.example/pluginfile.php/7701/mod_resource/content/2/Week03_Notes.txt?forcedownload=1',
      filename: 'Week03_Notes.txt',
    });
    assert.equal(hit.source, 'offline_vault');
    assert.equal(hit.localPath, vaultFile);

    // 2. Materializing to a custom destination copies atomically from OfflineVault with zero network calls
    const outPath = path.join(tmp, 'exported', 'Week03_Notes.txt');
    const copied = await dm.materializeToDest(neverCalledClient, {
      fileurl: 'https://moodle.example/pluginfile.php/7701/mod_resource/content/2/Week03_Notes.txt',
      filename: 'Week03_Notes.txt',
      destPath: outPath,
    });
    assert.equal(copied.source, 'offline_vault');
    assert.equal(fs.readFileSync(outPath, 'utf8'), 'Database Normalization and BCNF rules explanation.');

    // 3. After download to read_cache, subsequent download_material reuses read_cache without network
    const cacheTargetUrl = 'https://moodle.example/pluginfile.php/8801/mod_resource/content/1/Handout.txt';
    const oneShotClient = {
      async downloadFile(_url, destPath) {
        networkCalls += 1;
        fs.mkdirSync(path.dirname(destPath), { recursive: true });
        fs.writeFileSync(destPath, 'Handout body from remote', 'utf8');
        return destPath;
      },
    };
    await dm.fetchToCache(oneShotClient, { fileurl: cacheTargetUrl, filename: 'Handout.txt' });
    assert.equal(networkCalls, 1);

    const outHandout = path.join(tmp, 'exported', 'Handout.txt');
    const fromReadCache = await dm.materializeToDest(neverCalledClient, {
      fileurl: cacheTargetUrl,
      filename: 'Handout.txt',
      destPath: outHandout,
    });
    assert.equal(fromReadCache.source, 'read_cache');
    assert.equal(fs.readFileSync(outHandout, 'utf8'), 'Handout body from remote');
    assert.equal(networkCalls, 1);

    // 4. Stale timemodified/filesize cache check bypasses stale cache cleanly
    const staleCheck = dm.resolveCachedFile({
      fileurl: cacheTargetUrl,
      filename: 'Handout.txt',
      timemodified: 9999999999,
      filesize: 99999,
    });
    assert.equal(staleCheck, null);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('OfflineVault.syncCourse incrementally adds, skips unchanged, updates modified, removes deleted, and produces Spotlight snippets', async () => {
  const tmp = makeTempDir();
  try {
    const vault = new OfflineVault({ dataDir: tmp });

    let courseFiles = [
      {
        filename: 'Lecture02.txt',
        fileurl: 'https://moodle.example/pluginfile.php/101/mod_resource/content/1/Lecture02.txt',
        filesize: 120,
        timemodified: 1000,
        body: '--- Slide 1 ---\nCourse Introduction.\n\n--- Slide 2 ---\nNormalization prevents update anomalies in relational schemas.\n\n--- Slide 3 ---\nSummary.',
      },
      {
        filename: 'Budget.csv',
        fileurl: 'https://moodle.example/pluginfile.php/102/mod_resource/content/1/Budget.csv',
        filesize: 60,
        timemodified: 1000,
        body: '--- sheet1 ---\nRow 1, Normalization cost, 400',
      },
    ];
    let downloadsTriggered = 0;

    const fakeMoodle = {
      async getCourseContents() {
        return [
          {
            name: 'Week 2 Materials',
            modules: [
              {
                name: 'Slides & Data',
                files: courseFiles.map((f) => ({
                  type: 'file',
                  filename: f.filename,
                  fileurl: f.fileurl,
                  filesize: f.filesize,
                  timemodified: f.timemodified,
                  mimetype: 'text/plain',
                })),
              },
            ],
          },
        ];
      },
      async downloadFile(url, destPath) {
        downloadsTriggered += 1;
        const item = courseFiles.find((f) => f.fileurl === url);
        fs.mkdirSync(path.dirname(destPath), { recursive: true });
        fs.writeFileSync(destPath, item.body, 'utf8');
        return destPath;
      },
    };

    // Sync 1: initial sync downloads 2 files
    const s1 = await vault.syncCourse(fakeMoodle, 6012, 'IT6012', { politeDelayMs: 0 });
    assert.equal(s1.added, 2);
    assert.equal(s1.updated, 0);
    assert.equal(s1.removed, 0);
    assert.equal(downloadsTriggered, 2);

    // Search extracts Slide 2 context label, ext, matchCount, and word-boundary snippet
    const hits = vault.search('anomalies');
    assert.equal(hits.length, 1);
    assert.equal(hits[0].filename, 'Lecture02.txt');
    assert.equal(hits[0].ext, 'TXT');
    assert.equal(hits[0].locationLabel, 'Slide 2');
    assert.ok(hits[0].matchCount >= 1);
    assert.match(hits[0].snippet, /anomalies/);

    const sheetHits = vault.search('Normalization');
    const budgetHit = sheetHits.find((h) => h.filename === 'Budget.csv');
    assert.ok(budgetHit);
    assert.equal(budgetHit.locationLabel, 'Sheet 1');

    // Sync 2: unchanged metadata skips all downloads
    const s2 = await vault.syncCourse(fakeMoodle, 6012, 'IT6012', { politeDelayMs: 0 });
    assert.equal(s2.added, 0);
    assert.equal(s2.updated, 0);
    assert.equal(s2.unchanged, 2);
    assert.equal(downloadsTriggered, 2, 'Unchanged sync must perform zero file downloads');

    // Sync 3: bump timemodified on Lecture02, remove Budget.csv, add Lab03.txt
    courseFiles = [
      {
        ...courseFiles[0],
        timemodified: 2000,
        body: '--- Slide 2 ---\nUpdated anomalies slide.',
      },
      {
        filename: 'Lab03.txt',
        fileurl: 'https://moodle.example/pluginfile.php/103/mod_resource/content/1/Lab03.txt',
        filesize: 45,
        timemodified: 2000,
        body: 'Lab 3 instructions',
      },
    ];
    const s3 = await vault.syncCourse(fakeMoodle, 6012, 'IT6012', { politeDelayMs: 0 });
    assert.equal(s3.added, 1);
    assert.equal(s3.updated, 1);
    assert.equal(s3.removed, 1);
    assert.equal(downloadsTriggered, 4);
    assert.equal(vault.getStatus().totalFiles, 2);

    // 4. A course that suddenly lists nothing (hidden after the term, or a bad answer) keeps its saved files
    await assert.rejects(vault.syncCourse({ ...fakeMoodle, getCourseContents: async () => [] }, 6012, 'IT6012', { politeDelayMs: 0 }), /saved copies were kept/);
    assert.equal(vault.getStatus().totalFiles, 2);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('a copied data folder reads its own cached files, never the ones its saved paths name', async () => {
  const tmp = makeTempDir();
  try {
    const url = 'https://lms.example/files/9/Handout.txt';
    let calls = 0;
    const client = {
      async downloadFile(_url, destPath) {
        calls += 1;
        fs.mkdirSync(path.dirname(destPath), { recursive: true });
        fs.writeFileSync(destPath, 'Handout', 'utf8');
      },
    };
    const first = path.join(tmp, 'first');
    const second = path.join(tmp, 'second');
    await new DownloadManager({ dataDir: first, minSpacingMs: 0 }).fetchToCache(client, { fileurl: url, filename: 'Handout.txt' });
    fs.cpSync(first, second, { recursive: true });

    const copy = new DownloadManager({ dataDir: second, minSpacingMs: 0 });
    const hit = await copy.fetchToCache(client, { fileurl: url, filename: 'Handout.txt' });
    assert.equal(path.dirname(hit.localPath), copy.readCacheDir);
    assert.equal(calls, 1, 'the copied file is used');

    fs.rmSync(hit.localPath);
    const again = await copy.fetchToCache(client, { fileurl: url, filename: 'Handout.txt' });
    assert.equal(path.dirname(again.localPath), copy.readCacheDir);
    assert.equal(calls, 2, 'a missing copy is downloaded again');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('a vault file left behind in an old folder is downloaded again instead of refused', async () => {
  const { createMaterialFiles } = require('../../src/main/ipc/notebook/materials');
  const tmp = makeTempDir();
  try {
    const left = path.join(tmp, 'old-vault', 'a.pdf');
    const vault = path.join(tmp, 'data', 'offline_vault');
    const inside = path.join(vault, 'a.pdf');
    for (const file of [left, inside]) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, 'x');
    }
    let found = left;
    const asked = [];
    const { localFile } = createMaterialFiles({
      app: { getPath: () => path.join(tmp, 'data') },
      offlineVault: { rootDir: vault, getFilesDir: () => vault, findLocalFile: () => ({ localPath: found }) },
      downloadManager: { readCacheDir: path.join(tmp, 'data', 'read_cache'), fetchToCache: async (_source, request) => { asked.push(request.bypassCache); return { localPath: 'fresh' }; } },
      addonHost: { fileSources: { get: () => ({ label: 'Demo' }), sameAllowedOrigin: () => true } },
    });
    const entry = { kind: 'remote', provider: 'demo', fileurl: 'https://lms.example/a.pdf', name: 'a.pdf' };
    assert.equal(await localFile(entry), 'fresh');
    assert.deepEqual(asked, [true], 'the vault copy is not offered a second time');
    found = inside;
    assert.equal(await localFile(entry), inside);
    assert.equal(asked.length, 1);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

const test = require('node:test');
const { EXPECTED_MCP_TOOL_COUNT, EXPECTED_MCP_TOOL_NAMES } = require('../shared/contracts');
const assert = require('node:assert/strict');
const { readSourceGroup } = require('../shared/sourceTree');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');

const { OfflineVault } = require('../../src/services/offlineVault');
const { DownloadManager } = require('../../src/services/downloadManager');
const { extractMaterialText } = require('../../src/services/documentExtractor');
const { createConfigStore } = require('../../src/services/configStore');
const { startHttpServer } = require('../../src/mcp/mcpServer');
const { createElectronMockHarness } = require('../e2e/helpers/electronRunner');

function makeTempDir(prefix = 'polykit-m14-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function parseMcpHttpBody(rawText, contentType = '') {
  if (contentType.includes('text/event-stream') || rawText.includes('event: message')) {
    const dataLine = rawText.split(/\r?\n/).find((line) => line.startsWith('data:'));
    if (dataLine) return JSON.parse(dataLine.slice(5).trim());
  }
  return JSON.parse(rawText);
}

test('OfflineVault supports custom folder, structured Course/Section/File layout, migration, disk usage, removal & MCP cache reuse', async () => {
  const tmp = makeTempDir();
  const customDir = path.join(tmp, 'MyPolyKitFiles');
  try {
    const store = createConfigStore({ dataDir: tmp });
    store.saveConfig({ offline_vault: { custom_dir: customDir } });
    assert.equal(store.loadConfig().offline_vault.custom_dir, path.resolve(customDir));
    // Partial save must preserve offline_vault.custom_dir
    store.saveConfig({ theme: 'light' });
    assert.equal(store.loadConfig().offline_vault.custom_dir, path.resolve(customDir));

    const vault = new OfflineVault({
      dataDir: tmp,
      getCustomDir: () => store.loadConfig().offline_vault.custom_dir,
    });

    const mockClient = {
      async getCourseContents() {
        return [
          {
            id: 1,
            name: 'Week 1: Foundations',
            modules: [
              {
                id: 11,
                name: 'Lecture Slides',
                modname: 'resource',
                files: [
                  {
                    type: 'file',
                    filename: 'Week1_Intro.txt',
                    fileurl: 'https://moodle.example/pluginfile.php/10/mod_resource/content/1/Week1_Intro.txt',
                    filesize: 44,
                    timemodified: 1700000100,
                    mimetype: 'text/plain',
                  },
                ],
              },
            ],
          },
        ];
      },
      async downloadFile(_url, destPath) {
        fs.mkdirSync(path.dirname(destPath), { recursive: true });
        fs.writeFileSync(destPath, 'Example University BCNF Normalization Guide', 'utf8');
        return destPath;
      },
    };

    const syncRes = await vault.syncCourse(mockClient, 585, 'IT6011', {
      forceRefresh: true,
      politeDelayMs: 0,
      courseFullname: 'IT6011 Network Security',
    });
    assert.equal(syncRes.added, 1);

    const status = vault.getDetailedStatus();
    assert.equal(status.isCustomDir, true);
    assert.equal(status.courseList.length, 1);
    assert.equal(status.courseList[0].courseFullname, 'IT6011 Network Security');
    assert.ok(status.courseList[0].totalBytes >= 44);
    const expectedSubpath = path.join(customDir, 'IT6011', 'Week 1 Foundations', 'Week1_Intro.txt');
    assert.ok(fs.existsSync(expectedSubpath), `Expected structured file at ${expectedSubpath}`);

    // Spotlight search finds file in custom folder
    const hits = vault.search('Normalization', {});
    assert.equal(hits.length, 1);
    assert.equal(hits[0].localPath, expectedSubpath);

    // DownloadManager & MCP share files from custom folder with zero network calls
    const dm = new DownloadManager({ dataDir: tmp, offlineVault: vault });
    const cacheHit = dm.resolveCachedFile({
      fileurl: 'https://moodle.example/pluginfile.php/10/mod_resource/content/1/Week1_Intro.txt?token=abc',
      filename: 'Week1_Intro.txt',
    });
    assert.equal(cacheHit?.source, 'offline_vault');
    assert.equal(cacheHit?.localPath, expectedSubpath);

    // Migrate back to default vault dir cleanly
    const migrated = vault.setCustomDir('', { migrate: true });
    assert.equal(migrated.isCustomDir, false);
    assert.equal(fs.existsSync(expectedSubpath), false);
    const hitsAfterMove = vault.search('Normalization', {});
    assert.equal(hitsAfterMove.length, 1);
    assert.ok(fs.existsSync(hitsAfterMove[0].localPath));

    // Verify MCP server reuses custom dir via getSharedDownloadContext
    const customDir2 = path.join(tmp, 'MovedVault2');
    vault.setCustomDir(customDir2, { migrate: true });
    store.saveConfig({ offline_vault: { custom_dir: customDir2 } });
    const mcpSrv = await startHttpServer({ port: 0, deps: { dataDir: tmp } });
    try {
      const resp = await fetch(`http://127.0.0.1:${mcpSrv.port}/health`);
      const health = await resp.json();
      assert.equal(health.tools, EXPECTED_MCP_TOOL_COUNT);
    } finally {
      await new Promise((r) => mcpSrv.httpServer.close(r));
    }

    // Remove subject cleans up files & Spotlight index
    const afterRemove = vault.removeCourse(585);
    assert.equal(afterRemove.totalFiles, 0);
    assert.equal(vault.search('Normalization', {}).length, 0);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('documentExtractor PDF fallback handles TJ kerning and hex strings cleanly', () => {
  const pdfStreamContent = 'BT\n[(Net) -10 (work) -220 (Secur) 5 (ity)] TJ\n<43616d707573> Tj\nET';
  const compressed = zlib.deflateSync(Buffer.from(pdfStreamContent, 'latin1'));
  const fakePdf = Buffer.concat([
    Buffer.from('%PDF-1.4\n1 0 obj\n<< /Length 99 >>\nstream\n', 'latin1'),
    compressed,
    Buffer.from('\nendstream\nendobj\n%%EOF', 'latin1'),
  ]);
  const res = extractMaterialText(fakePdf, { filename: 'lecture.pdf' });
  assert.match(res.text, /Network Security/i);
  assert.match(res.text, /Campus/);
});

test('main.js allows mailto: & custom vault dir', async () => {
  const tmp = makeTempDir();
  const prevDataDir = process.env.POLYKIT_DATA_DIR;
  process.env.POLYKIT_DATA_DIR = tmp;
  const harness = createElectronMockHarness({ dataDir: tmp, platform: 'win32' });
  try {
    const api = harness.loadPreload();
    assert.equal(api.moodle, undefined, 'moodle namespace removed in 4.0.0');
    assert.equal(typeof api.vault.setCustomDir, 'function');

    harness.electronMock.shell.openPath = async () => '';
    const mainMod = harness.loadMain();
    assert.equal(typeof mainMod.runVaultSyncAll, 'function');
    assert.equal(await harness.invokeIpc('shell:openExternal', 'mailto:ali@example.edu?subject=Hi'), true);
    assert.equal(await harness.invokeIpc('shell:openExternal', 'file:///C:/Windows/win.ini'), false);

    const customDir = path.join(tmp, 'CustomVault');
    // Unapproved directory must be rejected until chosen via the native picker.
    const unapprovedRes = await harness.invokeIpc('vault:setCustomDir', customDir, { migrate: false });
    assert.equal(unapprovedRes.success, false);
    harness.electronMock.dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [customDir] });
    const pickRes = await harness.invokeIpc('vault:pickCustomDir');
    assert.equal(pickRes.success, true);
    assert.equal(pickRes.dirPath, path.resolve(customDir));
    const setRes = await harness.invokeIpc('vault:setCustomDir', customDir, { migrate: false });
    assert.equal(setRes.success, true);
    assert.equal(setRes.status.filesDir, path.resolve(customDir));
    const openRes = await harness.invokeIpc('vault:openFolder', customDir);
    assert.equal(openRes.success, true);
  } finally {
    harness.restore();
    if (prevDataDir === undefined) delete process.env.POLYKIT_DATA_DIR;
    else process.env.POLYKIT_DATA_DIR = prevDataDir;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Renderer index.html & app.js expose Offline Manager, Instructor Cards, lazy section rendering, and video cards cleanly', () => {
  const html = readSourceGroup('html');
  const appJs = readSourceGroup('renderer');
  assert.ok(!html.includes('id="dash-live-class-strip"'), 'Recorded lectures banner should be removed from Today schedule');
  for (const id of [
    'btn-dash-instructors-toggle',
    'dash-instructors-strip',
    'settings-offline-card',
    'set-vault-dir-label',
    'btn-set-vault-pick-dir',
    'settings-vault-courses-list',
    'bbb-recordings-sheet',
    'instructor-card-popover',
  ]) {
    assert.ok(html.includes(`id="${id}"`), `Missing DOM landmark #${id} in index.html`);
  }
  assert.ok(appJs.includes('renderSettingsOfflineVault'), 'Missing Settings offline vault manager in app.js');
});

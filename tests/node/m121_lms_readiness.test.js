'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');

const { createFileSources } = require('../../src/main/fileSources');
const { OfflineVault } = require('../../src/services/offlineVault');

test('fileSources default downloadFile attaches Authorization same-origin and strips on cross-origin redirect', async () => {
  const seen = { origin1Auth: null, origin2Auth: null };
  const s2 = http.createServer((req, res) => {
    seen.origin2Auth = req.headers.authorization || null;
    res.writeHead(200, { 'Content-Type': 'text/plain', 'Content-Length': '5' });
    res.end('hello');
  });
  await new Promise((resolve) => s2.listen(0, '127.0.0.1', resolve));
  const port2 = s2.address().port;

  const s1 = http.createServer((req, res) => {
    seen.origin1Auth = req.headers.authorization || null;
    res.writeHead(302, { Location: `http://127.0.0.1:${port2}/signed-file` });
    res.end();
  });
  await new Promise((resolve) => s1.listen(0, '127.0.0.1', resolve));
  const port1 = s1.address().port;

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-fs-'));
  try {
    const registry = createFileSources();
    registry.register('canvas', {
      id: 'canvas',
      label: 'Canvas',
      isAuthenticated: () => true,
      allowedOrigin: () => `http://127.0.0.1:${port1}`,
      matchesUrl: (u) => u.startsWith(`http://127.0.0.1:${port1}`),
      buildDownloadRequest: (ref) => ({
        url: ref.fileurl,
        headers: { Authorization: 'Bearer secret-test-token' },
      }),
    });
    const source = registry.get('canvas');
    const dest = path.join(tmp, 'out.txt');
    const out = await source.downloadFile(`http://127.0.0.1:${port1}/files/1/download`, dest);
    assert.equal(out.bytes, 5);
    assert.equal(fs.readFileSync(dest, 'utf8'), 'hello');
    assert.equal(seen.origin1Auth, 'Bearer secret-test-token');
    assert.equal(seen.origin2Auth, null, 'Authorization must be stripped on cross-origin redirect');
  } finally {
    s1.close();
    s2.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('OfflineVault syncCourse supports namespaced courseId and listCourseFiles', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-vault-'));
  try {
    const vault = new OfflineVault({ dataDir: tmp });
    const src = {
      id: 'canvas',
      listCourseFiles: async (courseId) => {
        assert.equal(courseId, 'canvas:7');
        return [
          {
            name: 'Module 1',
            modules: [
              {
                name: 'Intro',
                files: [
                  { filename: 'notes.txt', fileurl: 'http://localhost:3000/files/7/download?download_frd=1', filesize: 12, timemodified: 100, mimetype: 'text/plain' },
                ],
              },
            ],
          },
        ];
      },
      normalizeUrl: (u) => u.split('?')[0],
      downloadFile: async (_url, destPath) => {
        fs.mkdirSync(path.dirname(destPath), { recursive: true });
        fs.writeFileSync(destPath, 'Canvas notes');
        return { localPath: destPath, bytes: 12 };
      },
    };
    const res = await vault.syncCourse(src, 'canvas:7', 'CS101', { politeDelayMs: 0 });
    assert.equal(res.success, true);
    assert.equal(res.indexedFiles, 1);
    const hits = vault.search('Canvas');
    assert.equal(hits.length, 1);
    assert.equal(hits[0].courseShortname, 'CS101');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('PolyKitAddonSlots allows multiple LMS addons to register the same logical spotlight scope id', () => {
  const slotsPath = require.resolve('../../src/renderer/core/addonSlots.js');
  delete require.cache[slotsPath];
  const prevWin = global.window;
  global.window = {};
  try {
    require(slotsPath);
    const slots = global.window.PolyKitAddonSlots;
    slots.addSpotlightScope({ key: 'moodle:assign', addonId: 'moodle', id: 'assign', aliases: ['hw'], label: 'Moodle Assignments', search: () => [] });
    slots.addSpotlightScope({ key: 'canvas:assign', addonId: 'canvas', id: 'assign', aliases: ['hw'], label: 'Canvas Assignments', search: () => [] });
    assert.equal(slots.spotlightScopes().length, 2);
    assert.throws(() => {
      slots.addSpotlightScope({ key: 'canvas:assign', addonId: 'canvas', id: 'assign', aliases: [], label: 'Dup', search: () => [] });
    }, /already has a scope/);
  } finally {
    global.window = prevWin;
  }
});

test('buttons that offer course addons open the store at them, and api.help.open exists in the addon host catalog', () => {
  const read = (rel) => fs.readFileSync(path.join(__dirname, '../../src/renderer', rel), 'utf8');
  const { CATEGORIES } = require('../../src/shared/addonCategories');
  for (const file of ['index.html', 'features/today/widgets/connectBanners.js']) {
    const [, category] = /data-store-category="([^"]+)"/.exec(read(file));
    assert.ok(CATEGORIES.includes(category), file);
  }
  assert.match(read('features/store/index.js'), /dataset\.storeCategory/);
  assert.match(read('core/addons.js'), /open\(pageId,\s*sectionId\s*=\s*null\)/);
});

test('Study Hub ribbon and overview markup include Pull Quiz surface hosts', () => {
  const markup = fs.readFileSync(path.join(__dirname, '../../src/renderer/features/notebook/markup.js'), 'utf8');
  const ribbon = fs.readFileSync(path.join(__dirname, '../../src/renderer/features/notebook/ribbon.js'), 'utf8');
  const overview = fs.readFileSync(path.join(__dirname, '../../src/renderer/features/notebook/overview.js'), 'utf8');
  assert.match(markup, /data-surface-host="study\.ribbon\.study"/);
  assert.match(ribbon, /data-surface-host="study\.ribbon\.study"/);
  assert.match(ribbon, /bindHost/);
  assert.match(overview, /renderInto\(emptyHost,\s*'study\.overview\.empty'/);
});

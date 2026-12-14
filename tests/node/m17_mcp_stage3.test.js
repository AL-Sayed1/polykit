'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawnSync } = require('child_process');
const { EXPECTED_MCP_TOOL_COUNT } = require('../shared/contracts');

const ROOT = path.resolve(__dirname, '..', '..');

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.name.endsWith('.js')) out.push(full);
  }
  return out;
}

test('requiring mcpServer.js performs no filesystem I/O outside an empty home', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-iso-'));
  const env = {
    ...process.env,
    HOME: home,
    USERPROFILE: home,
    APPDATA: path.join(home, 'AppData'),
    XDG_CONFIG_HOME: path.join(home, 'cfg'),
  };
  delete env.POLYKIT_DATA_DIR;
  delete env.POLYKIT_CONFIG_PATH;
  const res = spawnSync(process.execPath, ['-e', "require('./src/mcp/mcpServer.js')"], { cwd: ROOT, env, encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr);
  assert.deepEqual(fs.readdirSync(home), []);
  fs.rmSync(home, { recursive: true, force: true });
});

test('Moodle client downloadFile() is only called inside downloadManager.js and offlineVault.js', () => {
  const offenders = [];
  const files = ['main', 'mcp', 'services'].flatMap((d) => walk(path.join(ROOT, 'src', d)));
  for (const file of files) {
    const rel = path.relative(ROOT, file).split(path.sep).join('/');
    if (rel === 'src/services/downloadManager.js' || rel === 'src/services/offlineVault.js') continue;
    if (/(client|moodleClient)\.downloadFile\(/i.test(fs.readFileSync(file, 'utf8'))) offenders.push(rel);
  }
  assert.deepEqual(offenders, []);
});

test('MCP HTTP: /health tool count comes from the registry; foreign Origin/Host is rejected', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-http-'));
  const { startHttpServer } = require('../../src/mcp/mcpServer');
  const stub = { reloadConfig() {}, isAuthenticated: false, configPath: path.join(dataDir, 'config.json') };
  const started = await startHttpServer({ port: 0, silent: true, deps: { client: stub, dataDir } });
  const request = (headers, method = 'GET', urlPath = '/health') =>
    new Promise((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port: started.port, path: urlPath, method, headers }, (res) => {
        let body = '';
        res.on('data', (c) => (body += c));
        res.on('end', () => resolve({ status: res.statusCode, body }));
      });
      req.on('error', reject);
      req.end();
    });
  try {
    const ok = await request({});
    assert.equal(JSON.parse(ok.body).tools, EXPECTED_MCP_TOOL_COUNT);
    assert.equal((await request({ Origin: 'https://evil.example' }, 'POST', '/mcp')).status, 403);
    assert.equal((await request({ Host: 'evil.example' })).status, 403);
    assert.equal((await request({ Origin: 'http://localhost:5173' })).status, 200);
  } finally {
    await new Promise((r) => started.httpServer.close(r));
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

test('tool manifest matches the frozen tool list and every module stays small', () => {
  const { ALL_TOOL_NAMES } = require('../../src/mcp/toolManifest');
  const { EXPECTED_MCP_TOOL_NAMES } = require('../shared/contracts');
  assert.deepEqual([...ALL_TOOL_NAMES].sort(), [...EXPECTED_MCP_TOOL_NAMES]);
  assert.ok(fs.readFileSync(path.join(ROOT, 'src', 'mcp', 'mcpServer.js'), 'utf8').split('\n').length < 300);
  for (const file of walk(path.join(ROOT, 'src', 'mcp'))) {
    assert.ok(fs.readFileSync(file, 'utf8').split('\n').length <= 700, `${file} exceeds 700 lines`);
  }
});

test('configStore.loadConfig hot path skips disk reads when config.json is unchanged and sees external writes', () => {
  const { createConfigStore } = require('../../src/services/configStore');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-cfg-'));
  const store = createConfigStore({ dataDir: dir });
  store.saveConfig({ theme: 'light' });
  const realRead = fs.readFileSync;
  let reads = 0;
  fs.readFileSync = function patched(file, ...rest) {
    if (String(file).endsWith('config.json')) reads += 1;
    return realRead.call(this, file, ...rest);
  };
  try {
    const first = store.loadConfig();
    first.theme = 'mutated-by-caller';
    assert.equal(store.loadConfig().theme, 'light');
    store.loadConfig();
    assert.equal(reads, 1);
    fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ theme: 'dark', padding: 'x'.repeat(8) }));
    assert.equal(store.loadConfig().theme, 'dark');
    assert.equal(reads, 2);
  } finally {
    fs.readFileSync = realRead;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('main log redacts secrets and rotates', () => {
  const { createLogger, redact, registerSecret } = require('../../src/main/log');
  registerSecret('super-secret-moodle-token');
  const out = redact('GET https://m.example/webservice/rest/server.php?wstoken=abc123def456&x=1 Bearer abcdefghijklmnop super-secret-moodle-token');
  assert.doesNotMatch(out, /abc123def456|abcdefghijklmnop|super-secret-moodle-token/);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-log-'));
  const log = createLogger({ dir, maxBytes: 200, maxFiles: 3 });
  for (let i = 0; i < 20; i += 1) log.error('test', `entry ${i} password=hunter2hunter2`);
  const files = fs.readdirSync(dir).sort();
  assert.ok(files.includes('main.log') && files.includes('main.log.1'));
  assert.ok(!files.some((f) => /main\.log\.[3-9]/.test(f)));
  for (const f of files) assert.doesNotMatch(fs.readFileSync(path.join(dir, f), 'utf8'), /hunter2hunter2/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('navigation guards deny popups and foreign navigations; CSP + no inline scripts in index.html', () => {
  const { installNavigationGuards } = require('../../src/main/window');
  const handlers = {};
  const opened = [];
  let openHandler = null;
  const win = { webContents: { on: (ev, fn) => (handlers[ev] = fn), setWindowOpenHandler: (fn) => (openHandler = fn) } };
  installNavigationGuards(win, { appIndexUrl: 'file:///app/index.html', shell: { openExternal: (u) => opened.push(u) } });
  assert.deepEqual(openHandler({ url: 'https://example.com/x' }), { action: 'deny' });
  assert.deepEqual(opened, ['https://example.com/x']);
  openHandler({ url: 'file:///etc/passwd' });
  assert.equal(opened.length, 1);
  let prevented = 0;
  handlers['will-navigate']({ preventDefault: () => (prevented += 1) }, 'https://evil.example/');
  handlers['will-navigate']({ preventDefault: () => (prevented += 1) }, 'file:///app/index.html#view');
  assert.equal(prevented, 1);

  const html = fs.readFileSync(path.join(ROOT, 'src', 'renderer', 'index.html'), 'utf8');
  assert.match(html, /http-equiv="Content-Security-Policy"[^>]*script-src 'self'/);
  assert.equal(/<script(?![^>]*\bsrc=)[^>]*>/i.test(html), false);
});

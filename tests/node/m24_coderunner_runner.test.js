'use strict';
// Stage K4: local CodeRunner grading service, custom toolchains, OS-specific install hints, settings store and the
// coderunner:* IPC boundary. Uses Node (always available: process.execPath) as the guaranteed toolchain.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-m24-'));
process.env.POLYKIT_DATA_DIR = TMP;
process.on('exit', () => {
  try {
    fs.rmSync(TMP, { recursive: true, force: true });
  } catch {
    /* best effort */
  }
});

const { CodeRunnerService, compareOutput } = require('../../src/services/codeRunner');
const { validateCustomToolchains, splitCommand } = require('../../src/services/codeRunner/customToolchains');
const { installHint, HINTS } = require('../../src/services/codeRunner/hints');
const settingsStore = require('../../src/services/codeRunner/settingsStore');
const { StudyDeckStore } = require('../../src/services/studyDeckStore');
const ipc = require('../../src/main/ipc/coderunner');

const NODE = `"${process.execPath}"`;
const fresh = (env) => {
  const dataDir = fs.mkdtempSync(path.join(TMP, 'svc-'));
  return { dataDir, svc: new CodeRunnerService({ dataDir, env: env || process.env, electron: false }) };
};
const tmpEmpty = (dataDir) => {
  const dir = path.join(dataDir, 'coderunner_tmp');
  return !fs.existsSync(dir) || fs.readdirSync(dir).length === 0;
};

test('function-style Node tests pass/fail and hidden results never expose test data', async () => {
  const { svc, dataDir } = fresh();
  const res = await svc.runTests({
    language: 'javascript',
    source: 'function sq(x) { return x * x; }',
    testCases: [
      { id: 'a', code: 'console.log(sq(3))', expected: '9', useAsExample: true },
      { id: 'b', code: 'console.log(sq(4))', expected: '15' },
      { id: 'c', code: 'console.log(sq(5))', expected: '25', hidden: true },
    ],
  });
  assert.equal(res.status, 'ok');
  assert.equal(res.total, 3);
  assert.equal(res.passCount, 2);
  assert.deepEqual(res.results.map((r) => r.passed), [true, false, true]);
  assert.equal(res.results[1].got.trim(), '16');
  const hidden = res.results[2];
  for (const k of ['expected', 'got', 'stdin', 'code', 'stderr']) assert.equal(k in hidden, false, `hidden result leaks ${k}`);
  assert.ok(tmpEmpty(dataDir), 'run folders are removed');
});

test('examples scope runs only example tests; program style feeds stdin', async () => {
  const { svc } = fresh();
  const testCases = [
    { id: 'a', stdin: '2 3\n', expected: '5', useAsExample: true },
    { id: 'b', stdin: '10 -4\n', expected: '6' },
  ];
  const source = "const [a,b]=require('fs').readFileSync(0,'utf8').trim().split(/\\s+/).map(Number);console.log(a+b);";
  const ex = await svc.runTests({ language: 'nodejs', source, testCases, scope: 'examples', codeTemplate: 'program' });
  assert.equal(ex.total, 1);
  assert.equal(ex.passCount, 1);
  const all = await svc.runTests({ language: 'nodejs', source, testCases, codeTemplate: 'program' });
  assert.equal(all.passCount, 2);
});

test('compare modes: trim ignores trailing whitespace, exact does not', () => {
  assert.ok(compareOutput('5', '5  \r\n\n', 'trim'));
  assert.ok(!compareOutput('5', '5\n', 'exact'));
  assert.ok(compareOutput('a\nb\n', 'a\r\nb\r\n', 'exact'));
});

test('time limit kills an infinite loop and the output cap stops a flood', async () => {
  const { svc, dataDir } = fresh();
  const t0 = Date.now();
  const slow = await svc.runTests({ language: 'nodejs', source: 'while (true) {}', testCases: [{ expected: 'x' }], timeLimitSec: 1, codeTemplate: 'program' });
  assert.equal(slow.status, 'ok');
  assert.equal(slow.results[0].timedOut, true);
  assert.equal(slow.results[0].passed, false);
  assert.ok(Date.now() - t0 < 15000);
  const flood = await svc.runTests({ language: 'nodejs', source: "const fs = require('fs'); for (;;) fs.writeSync(1, 'x'.repeat(4096));", testCases: [{ expected: 'x' }], timeLimitSec: 5, codeTemplate: 'program' });
  assert.ok(flood.results[0].got.length <= 64 * 1024);
  assert.match(flood.results[0].stderr, /output limit/);
  await new Promise((r) => setTimeout(r, 300));
  assert.ok(tmpEmpty(dataDir));
});

test('child environment is minimal (no inherited secrets)', async () => {
  const { svc } = fresh({ ...process.env, POLYKIT_CANARY_SECRET: 'canary-123' });
  const res = await svc.runTests({
    language: 'nodejs',
    source: "console.log(process.env.POLYKIT_CANARY_SECRET || 'none'); console.log(process.cwd().includes('coderunner_tmp'))",
    testCases: [{ expected: 'none\ntrue' }],
    codeTemplate: 'program',
  });
  assert.equal(res.results[0].passed, true, res.results[0].got);
});

test('custom toolchain: compile errors are reported, function template wraps answers', async () => {
  const { svc } = fresh();
  const customToolchains = [
    { id: 'checked-js', label: 'Checked JS', fileName: 'prog.js', compile: `${NODE} --check {file}`, run: `${NODE} {file}`, functionTemplate: '{{ANSWER}}\nconsole.log(JSON.stringify({{TEST}}));' },
  ];
  const ok = await svc.runTests({ language: 'checked-js', source: 'const add = (a, b) => a + b;', testCases: [{ code: 'add(2, 3)', expected: '5' }], customToolchains });
  assert.equal(ok.status, 'ok');
  assert.equal(ok.passCount, 1);
  const bad = await svc.runTests({ language: 'checked-js', source: 'const add = (a, b) => {', testCases: [{ code: 'add(2, 3)', expected: '5' }], customToolchains });
  assert.equal(bad.status, 'compile_error');
  assert.ok(bad.compileOutput.length > 0);
  assert.equal(bad.passCount, 0);
});

test('missing toolchains and unknown languages return an install hint instead of running', async () => {
  const { svc } = fresh();
  const missing = await svc.runTests({
    language: 'ghost',
    source: 'x',
    testCases: [{ expected: '1' }],
    customToolchains: [{ id: 'ghost', label: 'Ghost', fileName: 'main.g', run: 'polykit-no-such-tool-xyz {file}' }],
  });
  assert.equal(missing.status, 'toolchain_missing');
  assert.equal(missing.toolchain.languageId, 'ghost');
  const unknown = await svc.runTests({ language: 'brainfudge', source: 'x', testCases: [{ expected: '1' }] });
  assert.equal(unknown.status, 'unsupported_language');
  assert.match(unknown.toolchain.hint.summary, /custom toolchain/);
});

test('custom toolchain validation rejects shell operators, folders in file names and bad placeholders', () => {
  const base = { id: 'x', label: 'X', fileName: 'main.x', run: 'xrun {file}' };
  assert.equal(validateCustomToolchains([base]).ok, true);
  const bad = [
    { ...base, run: 'xrun {file} | tee out' },
    { ...base, run: 'xrun {file} && del *' },
    { ...base, fileName: '../main.x' },
    { ...base, fileName: 'sub/main.x' },
    { ...base, run: 'xrun {secret}' },
    { ...base, run: '{file}' },
    { ...base, id: 'Bad Id' },
    { ...base, run: '' },
    { ...base, run: 'xrun "unclosed' },
    { ...base, functionTemplate: 'no placeholder' },
  ];
  for (const b of bad) assert.equal(validateCustomToolchains([b]).ok, false, JSON.stringify(b));
  assert.equal(validateCustomToolchains([base, { ...base }]).ok, false, 'duplicate ids');
  assert.equal(validateCustomToolchains(Array.from({ length: 21 }, (_, i) => ({ ...base, id: `x${i}` }))).ok, false);
  assert.deepEqual(splitCommand('"C:\\Program Files\\x.exe" -o {exe} \'a b\''), ['C:\\Program Files\\x.exe', '-o', '{exe}', 'a b']);
});

test('install hints are OS-specific: winget only on Windows, Homebrew only on macOS (I-9)', () => {
  for (const id of Object.keys(HINTS)) {
    const win = installHint(id, { platform: 'win32' });
    const mac = installHint(id, { platform: 'darwin' });
    const winText = JSON.stringify(win);
    const macText = JSON.stringify(mac);
    assert.doesNotMatch(winText, /brew|Homebrew|Terminal|xcode-select|macOS/i, `${id} win hint mentions macOS`);
    assert.doesNotMatch(macText, /winget|Windows|PowerShell/i, `${id} mac hint mentions Windows`);
    if (win.installer) assert.equal(win.installer, 'winget');
    if (mac.installer) assert.equal(mac.installer, 'brew');
  }
  const java = installHint('java', { platform: 'win32' });
  assert.equal(java.installCommand, 'winget install --id EclipseAdoptium.Temurin.21.JDK -e --source winget');
  assert.equal(java.canAutoInstall, true);
  assert.equal(installHint('java', { platform: 'darwin' }).installCommand, 'brew install --cask temurin@21');
  assert.equal(installHint('cpp', { platform: 'darwin' }).installCommand, 'xcode-select --install');
});

test('settings store validates and persists custom toolchains; MCP code never loads the runner', () => {
  const dir = fs.mkdtempSync(path.join(TMP, 'settings-'));
  assert.deepEqual(settingsStore.loadSettings(dir), { version: 1, warningAcknowledged: false, customToolchains: [] });
  assert.equal(settingsStore.saveSettings(dir, { customToolchains: [{ id: 'x', fileName: 'a/b', run: 'x' }] }).ok, false);
  assert.equal(settingsStore.saveSettings(dir, { warningAcknowledged: true, customToolchains: [{ id: 'fpc', label: 'FPC', fileName: 'main.pas', run: '{exe}', compile: 'fpc {file}' }] }).ok, true);
  assert.deepEqual(settingsStore.readCustomToolchainIds(dir), ['fpc']);
  const mcpDir = path.join(__dirname, '..', '..', 'src', 'mcp');
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  for (const f of walk(mcpDir).filter((f) => f.endsWith('.js'))) {
    const src = fs.readFileSync(f, 'utf8');
    assert.doesNotMatch(src, /codeRunner(?:\/index|\/toolchains|\/hints|\/languages)?['"]\)|child_process/, `${path.basename(f)} must not load execution code`);
  }
});

test('IPC: run requires acknowledgement, loads tests from the store and validates input', async () => {
  const dataDir = fs.mkdtempSync(path.join(TMP, 'ipc-'));
  const studyDeckStore = new StudyDeckStore({ dataDir });
  const deck = studyDeckStore.createDeck({
    title: 'JS',
    courseCode: 'IT1000',
    cards: [{ type: 'coderunner', prompt: 'Write add(a, b).', language: 'nodejs', test_cases: [{ code: 'console.log(add(2, 3))', expected: '5' }] }],
  });
  const cardId = studyDeckStore.getDeck(deck.id).cards[0].id;
  const handlers = {};
  ipc.register({
    ipcMain: { handle: (ch, fn) => (handlers[ch] = fn) },
    dialog: { showMessageBox: async () => ({ response: 1 }) },
    store: { getUserDataDir: () => dataDir },
    studyDeckStore,
    codeRunner: new CodeRunnerService({ dataDir, electron: false }),
    getMainWindow: () => null,
  });
  const source = 'const add = (a, b) => a + b;';
  assert.equal((await handlers['coderunner:run'](null, { deckId: deck.id, cardId, source })).code, 'needs_ack');
  assert.equal((await handlers['coderunner:acknowledge']()).success, true);
  const res = await handlers['coderunner:run'](null, { cardId, source });
  assert.equal(res.success, true, res.message);
  assert.equal(res.result.passCount, 1);
  assert.equal((await handlers['coderunner:run'](null, { cardId: 'nope', source })).success, false);
  assert.equal((await handlers['coderunner:run'](null, { cardId, source: 'x'.repeat(70 * 1024) })).success, false);
  assert.equal((await handlers['coderunner:run'](null, { cardId, source, scope: 'everything' })).success, false);
  assert.equal((await handlers['coderunner:run'](null, { cardId, source: 42 })).success, false);
  const saved = handlers['coderunner:saveToolchains'](null, [{ id: 'bad', fileName: 'x', run: 'a ; b' }]);
  assert.equal(saved.success, false);
  assert.match(saved.message, /shell/);
  const inst = await handlers['coderunner:install'](null, { languageId: 'java' });
  assert.equal(inst.success, false, 'declined confirmation never spawns an installer');
  assert.equal((await handlers['coderunner:install'](null, { languageId: '; rm -rf' })).success, false);
});

test('output that fills the cap exactly still stops the program at the next byte', async () => {
  const { svc } = fresh();
  // 16 writes of 4 KiB fill the 64 KiB cap exactly, as macOS pipes deliver them; then it keeps going.
  const t0 = Date.now();
  const flood = await svc.runTests({ language: 'nodejs', source: "const fs = require('fs'); for (let i = 0; i < 16; i += 1) fs.writeSync(1, 'x'.repeat(4096)); setTimeout(() => { for (;;) fs.writeSync(1, 'y'); }, 200);", testCases: [{ expected: 'x' }], timeLimitSec: 5, codeTemplate: 'program' });
  assert.equal(flood.results[0].got.length, 64 * 1024);
  assert.match(flood.results[0].stderr, /output limit/);
  assert.equal(flood.results[0].timedOut, false, 'stopped by the cap, not the time limit');
  assert.ok(Date.now() - t0 < 4500);
});

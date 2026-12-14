'use strict';

// Export and import: a round trip between two data folders, what a backup may hold, and what is refused.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');

const backups = require('../../src/services/backupService');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-backup-'));
const put = (dir, rel, value) => {
  const file = path.join(dir, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(value));
};
const get = (dir, rel) => JSON.parse(fs.readFileSync(path.join(dir, rel), 'utf8'));
const has = (dir, rel) => fs.existsSync(path.join(dir, rel));
// A stand-in keychain: every "computer" locks with its own mark.
const keychain = (mark) => ({
  isEncryptionAvailable: () => true,
  encryptString: (s) => Buffer.from(mark + s),
  decryptString: (b) => b.toString().slice(mark.length),
});
const locked = (mark, s) => `enc:${Buffer.from(mark + s).toString('base64')}`;

const SECRETS = ['synthetic-moodle-token', 'synthetic-mcp-token', 'synthetic-addon-password', 'synthetic-feed-key', 'synthetic-cookie'];

function source() {
  const dir = tmp();
  put(dir, 'config.json', {
    theme: 'light',
    moodle: { base_url: 'https://moodle.example.test', token: SECRETS[0], user_info: { fullname: 'Synthetic Student' } },
    mcp: { port: 7799, token: SECRETS[1] },
    addons: { demo: { settings: { colour: 'teal' }, secrets: { pw: locked('A:', SECRETS[2]) } } },
    offline_vault: { custom_dir: '/synthetic/folder' },
  });
  put(dir, 'todos.json', { todos: [{ id: 't1', title: 'Synthetic task' }], icsSubscriptions: [{ id: 's', url: `https://cal.example.test/${SECRETS[3]}.ics` }] });
  put(dir, 'study_decks.json', { decks: [{ id: 'd1' }] });
  put(dir, 'study_media/abc.png', Buffer.alloc(3 * 1024 * 1024, 7));
  put(dir, 'notes/index.json', { pages: [] });
  put(dir, 'notes/Course/Page.md', '# Synthetic');
  put(dir, 'dashboard/widgets/w.json', { id: 'w', approvedScopes: ['tasks'], approvedDomains: ['api.example.test'], approvedActions: [], approvedAt: 1 });
  put(dir, 'addons/demo/addon.json', { id: 'demo', name: 'Demo Addon' });
  put(dir, 'addons/.dev.json', ['/synthetic/dev']);
  put(dir, 'addon-data/demo/session.json', { cookie: SECRETS[4] });
  put(dir, 'preview_cache/x.bin', 'cache');
  return dir;
}

const exportTo = async (dir, password) => {
  const file = path.join(tmp(), 'out.pkbackup');
  await backups.exportBackup({ dataDir: dir, file, password, appVersion: '3.0.2', safeStorage: keychain('A:') });
  return file;
};

test('a password backup carries everything to another computer and locks secrets to it', async () => {
  const file = await exportTo(source(), 'long enough password');
  const bytes = fs.readFileSync(file);
  for (const secret of [...SECRETS, 'Synthetic task']) assert.equal(bytes.includes(secret), false, 'nothing readable in the file');
  const target = tmp();
  put(target, 'config.json', { theme: 'dark', mcp: { token: 'this-computer' }, offline_vault: { custom_dir: '/here' } });
  put(target, 'todos.json', { todos: [] });
  const info = await backups.stageImport({ dataDir: target, file, password: 'long enough password' });
  assert.deepEqual([info.logins, info.tasks, info.decks, info.pages, info.addons], [true, 1, 1, 1, ['Demo Addon']]);
  assert.equal(get(target, 'config.json').theme, 'dark', 'nothing changes before the confirmation');
  backups.confirmImport({ dataDir: target, safeStorage: keychain('B:') });
  const applied = backups.applyPendingImport({ dataDir: target });
  assert.equal(applied.applied, true);
  const config = get(target, 'config.json');
  assert.equal(config.theme, 'light');
  assert.equal(config.moodle.token, SECRETS[0]);
  assert.equal(config.mcp.token, 'this-computer');
  assert.equal(config.offline_vault.custom_dir, '/here');
  assert.equal(config.addons.demo.secrets.pw, locked('B:', SECRETS[2]));
  assert.equal(fs.statSync(path.join(target, 'study_media/abc.png')).size, 3 * 1024 * 1024);
  assert.deepEqual(get(target, 'dashboard/widgets/w.json').approvedScopes, []);
  assert.deepEqual(get(target, 'dashboard/widgets/w.json').approvedDomains, []);
  assert.equal(get(target, 'addon-data/demo/session.json').cookie, SECRETS[4]);
  assert.equal(has(target, 'addons/.dev.json'), false);
  assert.equal(has(target, 'preview_cache'), false);
  assert.equal(get(target, `${applied.backup}/config.json`).theme, 'dark', 'the old data is kept');
  assert.equal(has(target, '.import-staging'), false);
  assert.equal(backups.applyPendingImport({ dataDir: target }).applied, false, 'applied once');
});

test('a backup without a password holds no secret and keeps the sign-ins already here', async () => {
  const file = await exportTo(source(), '');
  const text = fs.readFileSync(file);
  const plain = zlib.gunzipSync(text.subarray(text.indexOf('\n', 6) + 1)).toString('latin1');
  for (const secret of [...SECRETS, 'Synthetic Student', '/synthetic/']) assert.equal(plain.includes(secret), false, secret);
  assert.equal(plain.includes(Buffer.from(`A:${SECRETS[2]}`).toString('base64')), false, 'not even locked');
  const target = tmp();
  put(target, 'config.json', { moodle: { token: 'mine' }, addons: { demo: { secrets: { pw: 'kept' } } } });
  put(target, 'todos.json', { todos: [], icsSubscriptions: [{ id: 'here', url: 'https://cal.example.test/mine.ics' }] });
  put(target, 'addon-data/demo/session.json', { cookie: 'mine' });
  assert.equal((await backups.stageImport({ dataDir: target, file })).logins, false);
  backups.confirmImport({ dataDir: target });
  backups.applyPendingImport({ dataDir: target });
  assert.equal(get(target, 'config.json').moodle.token, 'mine');
  assert.equal(get(target, 'config.json').addons.demo.secrets.pw, 'kept');
  assert.deepEqual(get(target, 'todos.json').icsSubscriptions.map((s) => s.id), ['here']);
  assert.equal(get(target, 'todos.json').todos.length, 1);
  assert.equal(get(target, 'addon-data/demo/session.json').cookie, 'mine');
});

test('a wrong password, a changed file and a short password are refused and nothing is left behind', async () => {
  const data = source();
  await assert.rejects(exportTo(data, 'short'), /at least 8/);
  const file = await exportTo(data, 'long enough password');
  const target = tmp();
  await assert.rejects(backups.stageImport({ dataDir: target, file, password: 'another password' }), /Wrong password/);
  const bytes = fs.readFileSync(file);
  bytes[bytes.length - 40] ^= 1;
  const tampered = `${file}.bad`;
  fs.writeFileSync(tampered, bytes);
  await assert.rejects(backups.stageImport({ dataDir: target, file: tampered, password: 'long enough password' }), /damaged/);
  await assert.rejects(backups.stageImport({ dataDir: target, file: path.join(data, 'todos.json') }), /not a PolyKit backup/);
  assert.equal(has(target, '.import-staging'), false);
  assert.throws(() => backups.confirmImport({ dataDir: target }), /no import/);
});

test('a backup cannot write outside the listed data', async () => {
  for (const bad of ['../x', 'notes/../../x', '/etc/x', 'C:/x', 'notes\\..\\x', 'logs/x', 'config.json/x', 'addons/.dev.json', 'notes//x']) {
    assert.equal(backups.safePath(bad), false, bad);
  }
  assert.equal(backups.safePath('notes/Course/Page.md'), true);
  const record = (p, body) => {
    const head = Buffer.from(JSON.stringify({ path: p, size: body.length }));
    const len = Buffer.alloc(4);
    len.writeUInt32BE(head.length);
    return Buffer.concat([len, head, body]);
  };
  const dir = tmp();
  const file = path.join(dir, 'evil.pkbackup');
  const body = Buffer.concat([record('manifest.json', Buffer.from('{"items":["notes"]}')), record('notes/../../escaped.txt', Buffer.from('x')), Buffer.alloc(4)]);
  fs.writeFileSync(file, Buffer.concat([Buffer.from('PKBK1\n{"version":1,"encrypted":false}\n'), zlib.gzipSync(body)]));
  const target = path.join(dir, 'data');
  fs.mkdirSync(target);
  await assert.rejects(backups.stageImport({ dataDir: target, file }), /outside/);
  assert.equal(has(dir, 'escaped.txt'), false);
});

'use strict';
// Widget sharing: one Today widget saved as a .pkwidget file and opened again by a classmate.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const share = require('../../src/shared/widgetShare');
const { DashboardWidgetStore } = require('../../src/services/dashboardWidgetStore');
const widgetPackage = require('../../src/shared/widgetPackage');
const { register } = require('../../src/main/ipc/dashboard');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-m94-'));
const dir = () => fs.mkdtempSync(path.join(TMP, 'd-'));
test.after(() => fs.rmSync(TMP, { recursive: true, force: true }));

const pkg = (extra = {}) => ({ title: 'Exam countdown', html: '<div id="n"></div><script>pk.get("tasks")</script>', scopes: ['tasks'], ...extra });

function harness({ save, open } = {}) {
  const handlers = {};
  const sent = [];
  const widgets = new DashboardWidgetStore({ dataDir: dir() });
  const downloads = dir();
  register({
    app: { getPath: () => downloads },
    ipcMain: { handle: (channel, fn) => { handlers[channel] = fn; } },
    store: { loadConfig: () => ({}), saveConfig() {} },
    dialog: { showSaveDialog: async (_w, opts) => save?.(opts) || { canceled: true }, showOpenDialog: async () => open?.() || { canceled: true }, showMessageBox: async () => ({ response: 0 }) },
    getMainWindow: () => ({ isDestroyed: () => false, webContents: { send: (c, p) => sent.push([c, p]) } }),
    dashboardLayoutStore: {},
    dashboardWidgetStore: widgets,
    dashboardNoteStore: {},
    widgetFetcher: {},
    checkEmbed: async () => ({ embeddable: true }),
  });
  const call = (channel, ...args) => handlers[channel]({}, ...args);
  return { call, widgets, sent, downloads };
}

test('an AI widget round-trips without the sender\'s approval', () => {
  const store = new DashboardWidgetStore({ dataDir: dir() });
  const rec = store.upsert(pkg());
  store.approve(rec.id, { expectedRevision: store.get(rec.id).revision });
  const text = share.buildShareFile('ai', store.get(rec.id));
  assert.doesNotMatch(text, /approved|revision|"id"|source/);
  const parsed = share.parseShareFile(text);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.kind, 'ai');
  assert.equal(parsed.widget.title, 'Exam countdown');
  assert.ok(widgetPackage.validatePackage(parsed.widget).ok);
});

test('Web page settings are cleaned on the way in and out', () => {
  const text = share.buildShareFile('web-page', { url: 'https://www.youtube-nocookie.com/embed/abc', link: 'https://youtu.be/abc', title: 'Lofi', seamless: true, refreshMinutes: 15, extra: 'x' });
  const parsed = share.parseShareFile(text);
  assert.deepEqual(parsed, { ok: true, kind: 'web-page', config: { url: 'https://www.youtube-nocookie.com/embed/abc', title: 'Lofi', link: 'https://youtu.be/abc', seamless: true, refreshMinutes: 15 } });
  const odd = share.parseShareFile(JSON.stringify({ polykit: 'widget', version: 1, kind: 'web-page', config: { url: 'https://a.example', refreshMinutes: 7, seamless: 'yes' } }));
  assert.deepEqual(odd.config, { url: 'https://a.example', title: 'Web page' });
  assert.throws(() => share.buildShareFile('web-page', { title: 'No address' }));
});

test('damaged, foreign and newer files give a plain message', () => {
  const cases = [
    ['', /empty/],
    ['not json', /not a PolyKit widget/],
    ['{"hello":1}', /not a PolyKit widget/],
    [JSON.stringify({ polykit: 'widget', version: 2, kind: 'ai' }), /newer PolyKit/],
    [JSON.stringify({ polykit: 'widget', version: 1, kind: 'game' }), /newer PolyKit/],
    [JSON.stringify({ polykit: 'widget', version: 1, kind: 'web-page', config: {} }), /no address/],
    [JSON.stringify({ polykit: 'widget', version: 1, kind: 'ai', widget: pkg({ html: '<script src="https://x.test/a.js"></script>' }) }), /damaged/],
    [`{"polykit":"widget","pad":"${'x'.repeat(share.MAX_FILE_BYTES)}"}`, /too large/],
  ];
  for (const [text, message] of cases) {
    const res = share.parseShareFile(text);
    assert.equal(res.ok, false, text.slice(0, 40));
    assert.match(res.message, message);
  }
});

test('file names come from the title and stay safe', () => {
  assert.equal(share.fileName('Exam countdown'), 'Exam countdown.pkwidget');
  assert.equal(share.fileName('a/b:c*?'), 'a b c.pkwidget');
  assert.equal(share.fileName(''), 'Widget.pkwidget');
  assert.ok(share.fileName('x'.repeat(200)).length <= 60 + '.pkwidget'.length);
});

test('export saves a file, and opening it adds a new unapproved shared widget', async () => {
  let saved;
  const sender = harness({ save: (opts) => { saved = opts; return { canceled: false, filePath: path.join(path.dirname(opts.defaultPath), 'mine') }; } });
  const rec = sender.widgets.upsert(pkg());
  sender.widgets.approve(rec.id, { expectedRevision: sender.widgets.get(rec.id).revision });
  const res = await sender.call('dashboard:exportWidget', { id: rec.id });
  assert.equal(res.success, true);
  assert.equal(res.name, 'mine.pkwidget');
  assert.equal(path.basename(saved.defaultPath), 'Exam countdown.pkwidget');
  assert.equal(path.dirname(saved.defaultPath), sender.downloads);
  const text = fs.readFileSync(res.path, 'utf8');

  const friend = harness();
  friend.widgets.upsert(pkg({ html: '<p>my own</p>', scopes: [] })); // same title already there
  const opened = await friend.call('dashboard:importWidget', text);
  assert.equal(opened.success, true);
  assert.equal(opened.kind, 'ai');
  assert.notEqual(opened.id, 'exam-countdown');
  const record = friend.widgets.get(opened.id);
  assert.equal(record.source, 'shared');
  assert.equal(widgetPackage.approvalState(record).approved, false);
  assert.match(friend.widgets.get('exam-countdown').html, /my own/);
  assert.deepEqual(friend.sent.at(-1), ['dashboard:changed', { type: 'widgets' }]);

  const bad = await friend.call('dashboard:importWidget', '{"nope":true}');
  assert.equal(bad.success, false);
  assert.match(bad.message, /not a PolyKit widget/);
});

test('Web page widgets share their settings, and cancelling saves nothing', async () => {
  const h = harness({ save: (opts) => ({ canceled: false, filePath: opts.defaultPath }) });
  const res = await h.call('dashboard:exportWidget', { web: { url: 'https://docs.google.com/document/d/x/preview', title: 'Notes', seamless: true } });
  assert.equal(res.success, true);
  const opened = await h.call('dashboard:importWidget', fs.readFileSync(res.path, 'utf8'));
  assert.deepEqual(opened, { success: true, kind: 'web-page', config: { url: 'https://docs.google.com/document/d/x/preview', title: 'Notes', seamless: true } });

  const quiet = harness();
  assert.deepEqual(await quiet.call('dashboard:exportWidget', { web: { url: 'https://a.example', title: 'A' } }), { success: false, cancelled: true });
  assert.deepEqual(await quiet.call('dashboard:openWidgetFile'), { success: false, cancelled: true });

  const big = path.join(dir(), 'big.pkwidget');
  fs.writeFileSync(big, 'x'.repeat(share.MAX_FILE_BYTES + 1));
  const opener = harness({ open: () => ({ canceled: false, filePaths: [big] }) });
  const tooBig = await opener.call('dashboard:openWidgetFile');
  assert.equal(tooBig.success, false);
  assert.match(tooBig.message, /too large/);
});

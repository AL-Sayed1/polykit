'use strict';
// B4/B5: widget packages, approval, scopes, MCP tools, the bridge, the watchdog and the frame rules.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { InMemoryTransport } = require('@modelcontextprotocol/sdk/inMemory.js');

const widgetPackage = require('../../src/shared/widgetPackage');
const { buildScope, SCOPE_NAMES } = require('../../src/shared/widgetScopes');
const { validateFrameUrl } = require('../../src/shared/frameUrl');
const { DashboardWidgetStore } = require('../../src/services/dashboardWidgetStore');
const { createPolykitMcpServer } = require('../../src/mcp/createServer');
const { buildWidgetDocument, WIDGET_CSP } = require('../../src/main/widgetDocument');
const { createWidgetResponder } = require('../../src/main/widgetProtocol');
const { installFrameGuards, isAllowedPermission } = require('../../src/main/frameGuards');
const { createBridge, RATE_LIMIT, FLOOD_LIMIT } = require('../../src/renderer/features/today/widgets/custom/bridge');
const { createWatchdog } = require('../../src/renderer/features/today/widgets/custom/watchdog');
const { REPO_ROOT } = require('../shared/sourceTree');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-m35-'));
const dir = () => fs.mkdtempSync(path.join(TMP, 'd-'));
test.after(() => fs.rmSync(TMP, { recursive: true, force: true }));

const pkg = (extra = {}) => ({ title: 'Cards due', html: '<div id="n"></div><script>pk.get("tasks")</script>', ...extra });

test('widget packages reject remote resources, nested frames and unknown fields', () => {
  assert.equal(widgetPackage.validatePackage(pkg()).ok, true);
  const bad = [
    { html: '<script src="https://x.test/a.js"></script>' },
    { html: '<img src="//x.test/a.png">' },
    { html: '<style>@import "a.css";</style>' },
    { html: '<iframe srcdoc="<script></script>"></iframe>' },
    { html: '<OBJECT data="data:text/html,x"></OBJECT>' },
    { html: `<p>${'x'.repeat(widgetPackage.MAX_HTML_BYTES)}</p>` },
    { scopes: ['passwords'] },
    { actions: ['submit-assignment'] },
    { onLoad: 'x' },
  ];
  for (const extra of bad) {
    const res = widgetPackage.validatePackage(pkg(extra));
    assert.equal(res.ok, false, JSON.stringify(extra).slice(0, 80));
    assert.ok(res.errors.every((e) => e.path && e.problem && e.expected));
  }
});

test('approval is required for new widgets and again when more access is requested', () => {
  const store = new DashboardWidgetStore({ dataDir: dir() });
  let rec = store.upsert(pkg({ scopes: ['tasks'] }), { id: 'w' });
  assert.equal(rec.approved, false);
  rec = store.approve('w', { expectedRevision: rec.revision });
  assert.equal(rec.approved, true);
  assert.equal(store.upsert(pkg({ title: 'Renamed', scopes: ['tasks'] }), { id: 'w' }).approved, true);
  assert.equal(store.upsert(pkg(), { id: 'w' }).approved, true, 'asking for less keeps approval');
  rec = store.upsert(pkg({ scopes: ['tasks', 'grades'], actions: ['open-url'] }), { id: 'w' });
  assert.equal(rec.approved, false);
  assert.deepEqual(rec.newScopes.sort(), ['grades', 'tasks']);
  assert.throws(() => store.approve('w', { expectedRevision: 'seen-an-older-version' }), { code: 'REVISION_CONFLICT' });
  assert.throws(() => store.confirmAction('w', 'start-pomodoro'), /not approved/);
  assert.throws(() => store.get('../../config'), /Invalid widget id/);
});

test('the widget protocol serves only approved widgets, sandboxed and without network access', async () => {
  const store = new DashboardWidgetStore({ dataDir: dir() });
  store.upsert(pkg(), { id: 'w' });
  const respond = createWidgetResponder({ widgetStore: store, rootDir: REPO_ROOT });
  const get = (url) => respond({ url });
  assert.equal((await get('polykit-widget://w-w/')).status, 403);
  assert.equal((await get('polykit-widget://w-missing/')).status, 404);
  assert.equal((await get('polykit-widget://w-w/..%2f..%2fconfig')).status, 404);
  assert.equal((await get('polykit-widget://frame/w')).status, 404);
  store.approve('w');
  const ok = await get('polykit-widget://w-w/?c=abc&theme=light');
  assert.equal(ok.status, 200);
  const csp = ok.headers.get('content-security-policy');
  assert.match(csp, /sandbox allow-scripts$/);
  for (const directive of ["default-src 'none'", "connect-src 'none'", "frame-src 'none'", "require-trusted-types-for 'script'", 'trusted-types default']) {
    assert.ok(WIDGET_CSP.includes(directive), directive);
  }
  assert.equal(/allow-same-origin|unsafe-eval|https?:/.test(csp), false);
});

test('the widget document installs the guard before widget code and drops stored nested frames', () => {
  const doc = buildWidgetDocument({ html: '<p id="mine">hi</p>' });
  assert.ok(doc.indexOf("createPolicy('default'") < doc.indexOf('id="mine"'));
  assert.ok(doc.includes('RTCPeerConnection'));
  assert.equal(buildWidgetDocument({ html: '<iframe srcdoc="x"></iframe>' }).includes('srcdoc="x"'), false);
});

test('scopes carry only picked fields: no tokens, URLs, paths or HTML', () => {
  const secret = { token: 'SECRET-TOKEN', password: 'SECRET-PW', url: 'https://portal.test/x', filepath: 'C:/Users/s/x', description: '<b>d</b>' };
  const row = { id: 1, name: 'A https://portal.test/f?token=SECRET-TOKEN', title: 'T', ...secret };
  const sources = {
    assignments: [row], quizzes: [row], todos: [row], courses: [row], grades: [{ ...row, items: [row] }],
    classSchedule: { courses: [{ ...row, meetings: [{ ...secret, days: ['Sun'] }] }] },
    attendance: { courses: [row] }, studyHubStats: { ...secret, decks: [row] }, pomodoro: secret, kip: secret,
  };
  assert.deepEqual([...SCOPE_NAMES].sort(), Object.keys(widgetPackage.SCOPES).sort());
  for (const name of SCOPE_NAMES) {
    assert.equal(/SECRET|portal\.test|C:\/Users|<b>/.test(JSON.stringify(buildScope(name, sources))), false, name);
  }
  assert.throws(() => buildScope('config', sources), /Unknown scope/);
});

test('the MCP widget tool creates and lists widgets but cannot approve or delete them', async () => {
  const root = dir();
  const server = createPolykitMcpServer({ client: {}, dataDir: root, turboMode: false });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'm35', version: '0.0.0' });
  await Promise.all([server.connect(a), client.connect(b)]);
  const call = async (name, args) => {
    const res = await client.callTool({ name, arguments: args });
    return { error: res.isError, text: res.content[0].text };
  };
  const rejected = await call('polykit_dashboard_widgets', { action: 'upsert', title: 'x', html: '<iframe></iframe>' });
  assert.equal(rejected.error, true);
  assert.match(JSON.parse(rejected.text).error, /"path":"html".*"expected"/);
  const created = JSON.parse((await call('polykit_dashboard_widgets', { action: 'upsert', ...pkg({ scopes: ['tasks'] }) })).text);
  assert.equal(created.widget.approved, false);
  const listed = JSON.parse((await call('polykit_dashboard_widgets', { action: 'list' })).text);
  assert.equal(listed.widgets[0].html, undefined);
  const one = JSON.parse((await call('polykit_dashboard_widgets', { action: 'list', widget_id: created.widget.id })).text);
  assert.ok(one.widgets[0].html.includes('pk.get'));
  const removal = await call('polykit_dashboard_widgets', { action: 'remove', widget_id: created.widget.id });
  assert.equal(removal.error, true);
  await client.close();
});

function bridgeUnderTest(extra = {}) {
  const sent = [];
  const ran = [];
  let t = 0;
  const bridge = createBridge({
    channel: 'chan',
    scopes: ['tasks'],
    actions: ['navigate'],
    getData: async (scope) => ({ scope }),
    runAction: async (name, arg) => { ran.push([name, arg]); return true; },
    post: (m) => sent.push(m),
    now: () => t,
    ...extra,
  });
  return { bridge, sent, ran, tick: (ms) => { t += ms; } };
}

test('bridge ignores foreign messages and refuses anything not approved', async () => {
  const { bridge, sent, ran } = bridgeUnderTest();
  for (const msg of [null, 'x', { pk: 1, c: 'other', type: 'get', id: 1, scope: 'tasks' }, { pk: 1, c: 'chan', type: 'eval', id: 1 },
    { pk: 1, c: 'chan', type: 'get', id: 1.5, scope: 'tasks' }, { pk: 1, c: 'chan', type: 'action', id: 1, name: 'navigate', arg: {} }]) {
    assert.equal(await bridge.handle(msg), false);
  }
  assert.equal(sent.length, 0);
  const ask = (m) => bridge.handle({ pk: 1, c: 'chan', ...m });
  await ask({ type: 'get', id: 1, scope: 'grades' });
  await ask({ type: 'action', id: 2, name: 'open-url', arg: 'https://x.test' });
  await ask({ type: 'get', id: 3, scope: 'tasks' });
  await ask({ type: 'action', id: 4, name: 'navigate:study' });
  assert.deepEqual(sent.map((m) => m.ok), [false, false, true, true]);
  assert.deepEqual(ran, [['navigate', 'study']]);
});

test('bridge rate limits and pushes subscriptions only when they change', async () => {
  let value = 1;
  const { bridge, sent, tick } = bridgeUnderTest({ getData: async () => value });
  for (let i = 0; i <= RATE_LIMIT; i += 1) await bridge.handle({ pk: 1, c: 'chan', type: 'get', id: i, scope: 'tasks' });
  assert.equal(sent.at(-1).error, 'Too many requests');
  tick(1000);
  await bridge.handle({ pk: 1, c: 'chan', type: 'subscribe', id: 99, scope: 'tasks' });
  const before = sent.length;
  await bridge.push();
  assert.equal(sent.length, before);
  value = 2;
  await bridge.push();
  assert.equal(sent.at(-1).value, 2);
});

test('bridge stops a widget that floods it, whatever it sends', async () => {
  let floods = 0;
  const { bridge, sent } = bridgeUnderTest({ onFlood: () => { floods += 1; } });
  for (let i = 0; i < FLOOD_LIMIT + 50; i += 1) await bridge.handle({ pk: 1, c: 'forged', type: 'heartbeat' });
  assert.equal(floods, 1);
  assert.equal(await bridge.handle({ pk: 1, c: 'chan', type: 'get', id: 1, scope: 'tasks' }), false);
  assert.equal(sent.length, 0);
});

test('the shim drops messages from other frames before widget code and disables document.write', () => {
  const doc = buildWidgetDocument({ html: '<p id="mine">hi</p>' });
  assert.ok(doc.indexOf('stopImmediatePropagation') < doc.indexOf('id="mine"'));
  assert.match(doc, /source !== host && source !== self/);
  assert.match(doc, /'open', 'write', 'writeln'/);
});

test('embedded pages cannot leave the web or use browser permissions', () => {
  let navigate;
  const handlers = {};
  installFrameGuards({
    webContents: { on: (_event, fn) => { navigate = fn; } },
    session: {
      setPermissionRequestHandler: (fn) => { handlers.request = fn; },
      setPermissionCheckHandler: (fn) => { handlers.check = fn; },
    },
  });
  const main = { url: 'file:///app/index.html', parent: null };
  const page = { url: 'https://ok.example/', parent: main };
  const blocked = (url, extra) => {
    let prevented = false;
    navigate({ isMainFrame: false, url, frame: page, initiator: page, preventDefault: () => { prevented = true; }, ...extra });
    return prevented;
  };
  for (const url of ['file:///c:/x', 'ms-calculator:', 'mailto:a@b.test', 'polykit-widget://w-a/', 'http://ok.example/']) {
    assert.equal(blocked(url), true, url);
    // A frame the page created itself still has about:blank; the initiator gives it away.
    assert.equal(blocked(url, { frame: { url: 'about:blank', parent: page } }), true, url);
  }
  assert.equal(blocked('https://other.example/'), false);
  assert.equal(blocked('file:///app/preview.pdf', { frame: { url: 'about:blank', parent: main }, initiator: main }), false, 'the app still loads its own previews');

  const ask = (permission, isMainFrame) => {
    let granted;
    handlers.request(null, permission, (value) => { granted = value; }, { isMainFrame });
    return granted;
  };
  for (const permission of ['openExternal', 'media', 'geolocation', 'notifications', 'clipboard-read']) {
    assert.equal(ask(permission, false), false, permission);
    assert.equal(handlers.check(null, permission, 'https://ok.example', { isMainFrame: false }), false, permission);
  }
  assert.equal(ask('fullscreen', false), true);
  assert.equal(ask('notifications', true), true);
  assert.equal(isAllowedPermission('media', undefined), true);
});

test('watchdog reports a silent visible widget, not a hidden or suspended one', () => {
  let t = 0;
  let visible = true;
  let dead = 0;
  const wd = createWatchdog({ timers: { setInterval: () => 1, clearInterval: () => {} }, isVisible: () => visible, onDead: () => { dead += 1; }, now: () => t });
  wd.start();
  const run = (seconds) => { for (let i = 0; i < seconds; i += 1) { t += 1000; wd.tick(); } };
  run(4);
  wd.beat();
  run(4);
  visible = false;
  run(30);
  visible = true;
  t += 60000; // the computer slept
  wd.tick();
  assert.equal(dead, 0);
  run(6);
  assert.equal(dead, 1);
});

test('embedded pages must be public https addresses', () => {
  assert.equal(validateFrameUrl('https://calendar.example.com/x?y=1').origin, 'https://calendar.example.com');
  for (const url of ['http://example.com', 'file:///c:/x', 'javascript:alert(1)', 'https://user:pw@example.com', 'https://localhost',
    'https://127.0.0.1', 'https://192.168.1.1', 'https://[::1]/', 'https://printer.local', 'nonsense', '']) {
    assert.equal(validateFrameUrl(url).ok, false, url);
  }
});

test('frame guards block unapproved sites and every request made from a widget', () => {
  let navigate;
  let before;
  installFrameGuards({
    webContents: { on: (_event, fn) => { navigate = fn; } },
    session: { webRequest: { onBeforeRequest: (_filter, fn) => { before = fn; } } },
    getApprovedOrigins: () => ['https://ok.example'],
    getWebContentsId: () => 1,
  });
  const main = { url: 'file:///app/index.html', parent: null };
  const widget = { url: 'polykit-widget://frame/w', parent: main };
  const cancelled = (details) => {
    let out;
    before({ webContentsId: 1, resourceType: 'subFrame', frame: { url: 'about:blank', parent: main }, ...details }, (r) => { out = r; });
    return Boolean(out.cancel);
  };
  assert.equal(cancelled({ url: 'https://ok.example/page' }), false);
  assert.equal(cancelled({ url: 'https://evil.example/' }), true);
  assert.equal(cancelled({ url: 'http://ok.example/' }), true);
  assert.equal(cancelled({ url: 'https://ok.example/', frame: widget }), true);
  assert.equal(cancelled({ url: 'https://ok.example/a.png', resourceType: 'image', frame: widget }), true);
  assert.equal(cancelled({ url: 'https://moodle.example/a.png', resourceType: 'image', frame: main }), false);
  let prevented = 0;
  navigate({ isMainFrame: false, frame: widget, url: 'https://evil.example', preventDefault: () => { prevented += 1; } });
  navigate({ isMainFrame: false, frame: { url: 'https://ok.example', parent: main }, url: 'https://ok.example/2', preventDefault: () => { prevented += 1; } });
  assert.equal(prevented, 1);
});

test('renderer never gives AI widgets a same-origin or popup sandbox', () => {
  const host = fs.readFileSync(path.join(REPO_ROOT, 'src/renderer/features/today/widgets/custom/host.js'), 'utf8');
  assert.ok(host.includes("setAttribute('sandbox', 'allow-scripts')"));
  const html = fs.readFileSync(path.join(REPO_ROOT, 'src/renderer/index.html'), 'utf8');
  const csp = html.match(/http-equiv="Content-Security-Policy"\s+content="([^"]+)"/)[1];
  assert.match(csp, /script-src 'self' polykit-addon:;/);
  assert.match(csp, /frame-src 'self' https: polykit-widget: polykit-asset:;/);
  assert.match(csp, /object-src 'none'/);
  assert.match(csp, /base-uri 'none'/);
});

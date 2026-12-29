'use strict';
// pk.fetch: domain permissions, the data-sharing rule, the main-process proxy, the bridge and the
// bento sizing rules that shipped with it. All network traffic is faked.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { EventEmitter } = require('node:events');
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { InMemoryTransport } = require('@modelcontextprotocol/sdk/inMemory.js');

const widgetPackage = require('../../src/shared/widgetPackage');
const grid = require('../../src/shared/bentoGrid');
const { DashboardWidgetStore } = require('../../src/services/dashboardWidgetStore');
const { WidgetFetcher, isPublicAddress, MAX_BYTES, LIMITS, CACHE_MS } = require('../../src/services/widgetFetch');
const { createPolykitMcpServer } = require('../../src/mcp/createServer');
const { createBridge } = require('../../src/renderer/features/today/widgets/custom/bridge');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-m36-'));
const dir = () => fs.mkdtempSync(path.join(TMP, 'd-'));
test.after(() => fs.rmSync(TMP, { recursive: true, force: true }));

const pkg = (extra = {}) => ({ title: 'Heatmap', html: '<div id="n"></div>', allowedDomains: ['api.example.com'], ...extra });

/** An approved widget plus a fetcher whose "internet" is the `routes` function. */
function setup({ widget = pkg(), routes, addresses = [{ address: '93.184.216.34', family: 4 }], ...options } = {}) {
  const store = new DashboardWidgetStore({ dataDir: dir() });
  const rec = store.upsert(widget, { id: 'w' });
  store.approve('w', { expectedRevision: rec.revision, shareData: true });
  const sent = [];
  const clock = { t: 1_000_000 };
  const request = (url, requestOptions, onResponse) => {
    const req = new EventEmitter();
    req.destroy = () => {};
    req.end = () => {
      sent.push({ url, options: requestOptions });
      const reply = (routes || (() => ({ body: '{"n":1}' })))(url);
      if (!reply) return;
      setImmediate(() => {
        if (reply.error) return req.emit('error', new Error(reply.error));
        const res = new EventEmitter();
        res.statusCode = reply.status || 200;
        res.headers = { 'content-type': 'application/json; charset=utf-8', ...reply.headers };
        onResponse(res);
        res.emit('data', Buffer.from(reply.body ?? ''));
        res.emit('end');
      });
    };
    return req;
  };
  const fetcher = new WidgetFetcher({ widgetStore: store, resolve: async () => addresses, request, now: () => clock.t, ...options });
  return { store, fetcher, sent, clock };
}

const URL_OK = 'https://api.example.com/data';

test('allowedDomains takes only exact public hostnames', () => {
  const ok = widgetPackage.validatePackage(pkg({ allowedDomains: ['API.GitHub.com', 'api.github.com', 'github.com'] }));
  assert.deepEqual(ok.value.allowedDomains, ['api.github.com', 'github.com']);
  for (const bad of ['localhost', '127.0.0.1', '10.0.0.8', '[::1]', 'printer.local', 'db.internal', 'router.lan', 'intranet',
    '*.github.com', 'https://github.com', 'github.com/users', 'github.com:8443', 'a@github.com', '']) {
    const res = widgetPackage.validatePackage(pkg({ allowedDomains: [bad] }));
    assert.equal(res.ok, false, bad);
    assert.equal(res.errors[0].path, 'allowedDomains[0]');
  }
  assert.equal(widgetPackage.validatePackage(pkg({ allowedDomains: Array.from({ length: 9 }, (_, i) => `a${i}.example.com`) })).ok, false);
});

test('personal data plus external domains is refused unless explicitly flagged', () => {
  for (const scope of ['grades', 'timetable', 'assignments', 'deadlines', 'tasks', 'myuni:records']) {
    const res = widgetPackage.validatePackage(pkg({ scopes: [scope] }));
    assert.equal(res.ok, false, scope);
    assert.equal(res.errors[0].path, 'shareDataWithDomains');
    assert.equal(widgetPackage.validatePackage(pkg({ scopes: [scope], shareDataWithDomains: true })).value.shareDataWithDomains, true);
    assert.equal(widgetPackage.validatePackage(pkg({ scopes: [scope], allowedDomains: [] })).ok, true, 'no domains, no flag needed');
  }
  const harmless = widgetPackage.validatePackage(pkg({ scopes: ['pomodoro', 'kip'], shareDataWithDomains: true }));
  assert.equal(harmless.value.shareDataWithDomains, false, 'the flag means nothing without personal data');
});

test('pk.fetch URLs must be https, standard port, no credentials and an approved host', () => {
  const check = (url) => widgetPackage.checkFetchUrl(url, ['api.example.com']);
  assert.deepEqual(check('https://API.example.com:443/a?b=1#c'), { ok: true, url: 'https://api.example.com/a?b=1', host: 'api.example.com' });
  for (const url of ['http://api.example.com/', 'https://api.example.com:8443/', 'https://u:p@api.example.com/',
    'https://example.com/', 'https://evil.api.example.com/', 'https://api.example.com.evil.com/', 'https://localhost/',
    'https://127.0.0.1/', 'https://2130706433/', 'https://[::1]/', 'https://nas.local/', 'file:///etc/passwd', '/relative',
    `https://api.example.com/${'x'.repeat(2100)}`]) {
    assert.equal(check(url).ok, false, url.slice(0, 60));
  }
});

test('approval is asked again for new domains, and for any new code when data can leave', () => {
  const store = new DashboardWidgetStore({ dataDir: dir() });
  let rec = store.upsert(pkg(), { id: 'w' });
  rec = store.approve('w', { expectedRevision: rec.revision });
  assert.equal(store.upsert(pkg({ html: '<p>v2</p>' }), { id: 'w' }).approved, true, 'new code, same permissions');
  rec = store.upsert(pkg({ allowedDomains: ['api.example.com', 'other.example.org'] }), { id: 'w' });
  assert.equal(rec.approved, false);
  assert.deepEqual(rec.newDomains, ['api.example.com', 'other.example.org'], 'the card lists everything being asked for');

  const sharing = pkg({ scopes: ['grades'], shareDataWithDomains: true });
  rec = store.upsert(sharing, { id: 'g' });
  assert.throws(() => store.approve('g', { expectedRevision: rec.revision }), /send your data/);
  assert.equal(store.get('g').approved, false);
  rec = store.approve('g', { expectedRevision: rec.revision, shareData: true });
  assert.equal(rec.approved, true);
  assert.equal(store.upsert(sharing, { id: 'g' }).approved, true, 'the same package stays approved');
  assert.equal(store.upsert({ ...sharing, html: '<p>changed</p>' }, { id: 'g' }).approved, false, 'changed code is asked about again');

  // Adding a domain to a widget that already reads data is a new permission too.
  rec = store.upsert({ title: 'T', html: '<p></p>', scopes: ['tasks'] }, { id: 't' });
  store.approve('t', { expectedRevision: rec.revision });
  rec = store.upsert(pkg({ scopes: ['tasks'], shareDataWithDomains: true }), { id: 't' });
  assert.equal(rec.approved, false);
});

test('only public internet addresses count as public', () => {
  for (const address of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '0.0.0.0',
    '100.64.0.1', '224.0.0.1', '255.255.255.255', '::1', '::', 'fe80::1', 'fc00::1', 'fd12::1', 'ff02::1', '::ffff:127.0.0.1',
    '::ffff:10.0.0.1', '64:ff9b::7f00:1', '2002:7f00:1::', '2001:db8::1', 'not-an-ip']) {
    assert.equal(isPublicAddress(address), false, address);
  }
  for (const address of ['8.8.8.8', '93.184.216.34', '172.32.0.1', '2606:4700::1111', '2a00:1450:4009::64']) {
    assert.equal(isPublicAddress(address), true, address);
  }
});

test('an approved widget gets the response; the request carries nothing of the user', async () => {
  const { fetcher, sent } = setup();
  const res = await fetcher.fetch('w', URL_OK);
  assert.equal(res.success, true);
  assert.deepEqual([res.status, res.ok, res.contentType, res.encoding, res.body], [200, true, 'application/json', 'text', '{"n":1}']);
  assert.equal(res.headers, undefined, 'response headers (and cookies) are not passed on');
  const [{ options }] = sent;
  assert.equal(options.method, 'GET');
  assert.equal(options.agent, false);
  assert.deepEqual(Object.keys(options.headers).sort(), ['accept', 'accept-encoding', 'user-agent']);
  // The connection goes to the address that was checked, whatever DNS says later.
  options.lookup('api.example.com', {}, (_e, address, family) => assert.deepEqual([address, family], ['93.184.216.34', 4]));
  options.lookup('api.example.com', { all: true }, (_e, list) => assert.equal(list[0].address, '93.184.216.34'));
});

test('unapproved widgets, domains and private addresses never reach the network', async () => {
  const pending = setup();
  pending.store.upsert(pkg({ allowedDomains: ['api.example.com', 'new.example.com'] }), { id: 'w' });
  assert.match((await pending.fetcher.fetch('w', URL_OK)).message, /not approved/);
  assert.match((await pending.fetcher.fetch('gone', URL_OK)).message, /not approved/);

  const other = setup();
  assert.match((await other.fetcher.fetch('w', 'https://other.example.com/')).message, /approved domains/);
  assert.match((await other.fetcher.fetch('w', 'http://api.example.com/')).message, /https/);
  assert.match((await other.fetcher.fetch('w', 'https://192.168.1.1/')).message, /Local, private/);

  const mixed = [{ address: '93.184.216.34', family: 4 }, { address: '127.0.0.1', family: 4 }];
  const rebound = setup({ addresses: mixed });
  assert.match((await rebound.fetcher.fetch('w', URL_OK)).message, /local or private/);
  assert.equal(pending.sent.length + other.sent.length + rebound.sent.length, 0);

  const removed = setup();
  removed.store.remove('w');
  assert.equal((await removed.fetcher.fetch('w', URL_OK)).success, false);
});

test('redirects are checked like the first request', async () => {
  const moved = (to) => (url) => (url.endsWith('/data') ? { status: 302, headers: { location: to } } : { body: 'moved here' });
  const same = setup({ routes: moved('/next') });
  assert.equal((await same.fetcher.fetch('w', URL_OK)).body, 'moved here');
  for (const to of ['https://evil.example.org/x', 'http://api.example.com/x', 'https://localhost/x']) {
    const { fetcher, sent } = setup({ routes: moved(to) });
    assert.equal((await fetcher.fetch('w', URL_OK)).success, false, to);
    assert.equal(sent.length, 1);
  }
  const loop = setup({ routes: () => ({ status: 301, headers: { location: '/data' } }) });
  assert.match((await loop.fetcher.fetch('w', URL_OK)).message, /redirects/);
});

test('large, unreadable and slow responses are refused; compressed ones are decoded', async () => {
  const large = setup({ routes: () => ({ body: 'x'.repeat(MAX_BYTES + 1) }) });
  assert.match((await large.fetcher.fetch('w', URL_OK)).message, /larger than 2 MB/);
  const bomb = setup({ routes: () => ({ headers: { 'content-encoding': 'gzip' }, body: zlib.gzipSync(Buffer.alloc(MAX_BYTES + 10)) }) });
  assert.equal((await bomb.fetcher.fetch('w', URL_OK)).success, false);
  const binary = setup({ routes: () => ({ headers: { 'content-type': 'application/octet-stream' }, body: 'MZ' }) });
  assert.match((await binary.fetcher.fetch('w', URL_OK)).message, /cannot return/);
  const slow = setup({ routes: () => null, timeoutMs: 20 });
  assert.match((await slow.fetcher.fetch('w', URL_OK)).message, /timed out/);
  const gz = setup({ routes: () => ({ headers: { 'content-encoding': 'gzip', 'content-type': 'text/html' }, body: zlib.gzipSync('<b>hi</b>') }) });
  assert.equal((await gz.fetcher.fetch('w', URL_OK)).body, '<b>hi</b>');
  const image = setup({ routes: () => ({ headers: { 'content-type': 'image/png' }, body: 'PNG' }) });
  const png = await image.fetcher.fetch('w', URL_OK);
  assert.deepEqual([png.encoding, png.body], ['dataUrl', `data:image/png;base64,${Buffer.from('PNG').toString('base64')}`]);
});

test('responses are cached, kept when a refresh fails, and shared between identical calls', async () => {
  let fail = false;
  const { fetcher, sent, clock } = setup({ routes: () => (fail ? { error: 'offline' } : { body: 'one' }) });
  const [a, b] = await Promise.all([fetcher.fetch('w', URL_OK), fetcher.fetch('w', URL_OK)]);
  assert.equal(a.body, b.body);
  assert.equal(sent.length, 1);
  assert.equal((await fetcher.fetch('w', URL_OK)).cached, true);
  assert.equal(sent.length, 1);
  clock.t += CACHE_MS + 1;
  fail = true;
  const stale = await fetcher.fetch('w', URL_OK);
  assert.deepEqual([stale.success, stale.stale, stale.body], [true, true, 'one']);
  assert.equal(sent.length, 2);
});

test('rate limits stop a hammering widget but not hours of auto-refresh', async () => {
  const burst = setup();
  const results = [];
  for (let i = 0; i < LIMITS.perMinute + 5; i += 1) results.push(await burst.fetcher.fetch('w', `${URL_OK}?n=${i}`));
  assert.equal(results.filter((r) => r.success).length, LIMITS.perMinute);
  assert.match(results.at(-1).message, /Too many requests/);

  const steady = setup();
  for (let minute = 0; minute < 180; minute += 1) {
    steady.clock.t += 61_000;
    for (const n of [1, 2, 3]) assert.equal((await steady.fetcher.fetch('w', `${URL_OK}?n=${n}`)).success, true, `minute ${minute}`);
  }
});

test('the bridge refuses non-GET requests and unapproved domains before asking the host', async () => {
  const posted = [];
  const asked = [];
  const bridge = createBridge({
    channel: 'c', domains: ['api.example.com'], post: (m) => posted.push(m),
    fetchUrl: async (url) => { asked.push(url); return { status: 200, body: 'ok' }; },
  });
  const call = async (extra) => {
    await bridge.handle({ pk: 1, c: 'c', type: 'fetch', id: posted.length, url: URL_OK, method: 'GET', ...extra });
    return posted.at(-1);
  };
  assert.match((await call({ method: 'POST' })).error, /GET/);
  assert.match((await call({ body: 'x' })).error, /GET/);
  assert.match((await call({ headers: { authorization: 'x' } })).error, /GET/);
  assert.match((await call({ url: 'https://evil.example.org/' })).error, /approved domains/);
  assert.match((await call({ url: 'https://127.0.0.1/' })).error, /Local, private/);
  assert.equal(asked.length, 0);
  const ok = await call({});
  assert.deepEqual([ok.ok, ok.value.body, asked], [true, 'ok', [URL_OK]]);
});

test('the MCP tool declares domains and explains a refused data combination in its own input names', async () => {
  const dataDir = dir();
  const server = createPolykitMcpServer({ dataDir, dashboardWidgetStore: new DashboardWidgetStore({ dataDir }) });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'm36', version: '1' });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  const call = (args) => client.callTool({ name: 'polykit_dashboard_widgets', arguments: { action: 'upsert', ...args } });

  const refused = await call({ title: 'G', html: '<p></p>', scopes: ['grades'], allowed_domains: ['api.example.com'] });
  assert.equal(refused.isError, true);
  assert.match(refused.content[0].text, /share_data_with_domains/);

  const ok = JSON.parse((await call({ title: 'G', html: '<p></p>', allowed_domains: ['api.example.com'] })).content[0].text);
  assert.equal(ok.widget.approved, false);
  assert.deepEqual(ok.widget.newDomains, ['api.example.com']);
  const list = JSON.parse((await client.callTool({ name: 'polykit_dashboard_widgets', arguments: { action: 'list' } })).content[0].text);
  assert.deepEqual(list.widgets[0].allowedDomains, ['api.example.com']);
  assert.equal('approvedDomains' in list.widgets[0], false);

  const { tools } = await client.listTools();
  const upsert = tools.find((t) => t.name === 'polykit_dashboard_widgets');
  for (const word of ['allowed_domains', 'share_data_with_domains', 'pk.fetch', 'pk.onRefresh', 'GET']) {
    assert.ok(upsert.description.includes(word), word);
  }
  await client.close();
});

test('the documented GitHub heatmap widget is a valid package', () => {
  const docs = fs.readFileSync(path.join(__dirname, '..', '..', 'docs', 'widgets.md'), 'utf8').replace(/\r\n/g, '\n');
  const html = docs.split('## Example: live GitHub contribution heatmap')[1].match(/```html\n([\s\S]*?)```/)[1];
  const res = widgetPackage.validatePackage({
    title: 'GitHub', html, allowedDomains: ['github.com'], refreshSeconds: 900, defaultSize: { w: 8, h: 3 }, minSize: { w: 6, h: 3 },
  });
  assert.deepEqual(res.errors, undefined);
  assert.equal(widgetPackage.checkFetchUrl('https://github.com/users/octocat/contributions', res.value.allowedDomains).ok, true);
});

test('cards cannot be sized below their minimum, and dropped cards land where shown', () => {
  const items = grid.layoutForBreakpoint(grid.defaultLayout(), 'lg');
  const min = { w: 4, h: 4 };
  const attendance = (list) => list.find((it) => it.i === 'quick-tasks');
  const shrunk = attendance(grid.resizeItem(items, 'quick-tasks', { w: 1, h: 1 }, 12, min));
  assert.deepEqual([shrunk.w, shrunk.h, shrunk.x + shrunk.w <= 12], [4, 4, true]);

  // A layout saved before minimums existed is grown, without overlaps.
  const small = items.map((it) => (it.i === 'quick-tasks' ? { ...it, w: 2, h: 2 } : it));
  const grown = grid.enforceMinimums(small, (it) => (it.i === 'quick-tasks' ? min : { w: 1, h: 1 }), 'lg');
  assert.deepEqual([attendance(grown).w, attendance(grown).h], [4, 4]);
  assert.ok(grown.every((a) => grown.every((b) => !grid.collides(a, b))));
  assert.equal(grid.enforceMinimums(items, () => ({ w: 1, h: 1 }), 'lg'), items);

  assert.deepEqual(grid.minForBreakpoint({ w: 7, h: 5 }, 'md'), { w: 6, h: 5 });
  assert.deepEqual(grid.minForBreakpoint({ w: 4, h: 3 }, 'md'), { w: 3, h: 3 });
  assert.deepEqual(grid.minForBreakpoint({ w: 7, h: 5 }, 'sm'), { w: 1, h: 5 });

  const inserted = grid.insertItem(items, { i: 'new', widget: 'starred', w: 4, h: 4 }, { x: 0, y: 0 }, 12);
  assert.deepEqual(inserted.find((it) => it.i === 'new'), { i: 'new', widget: 'starred', w: 4, h: 4, x: 0, y: 0 });
  assert.ok(inserted.every((a) => inserted.every((b) => !grid.collides(a, b))));
});

test('layouts saved with growing rows are refit once to fixed rows, and unchanged drags are not saved', () => {
  const { DashboardLayoutStore } = require('../../src/services/dashboardLayoutStore');
  const dataDir = dir();
  const store = new DashboardLayoutStore({ dataDir });
  fs.mkdirSync(path.join(dataDir, 'dashboard'), { recursive: true });
  const old = {
    version: 1,
    breakpoints: { lg: [
      { i: 'timetable', widget: 'timetable', x: 0, y: 0, w: 8, h: 5 },
      { i: 'kip-companion', widget: 'kip-companion', x: 8, y: 0, w: 4, h: 6 },
      { i: 'sticky-note-a1', widget: 'sticky-note', x: 0, y: 5, w: 3, h: 4 },
    ] },
    customWidgets: [],
  };
  fs.writeFileSync(store.file, JSON.stringify(old));
  const { layout } = store.get();
  const by = (id) => layout.breakpoints.lg.find((it) => it.i === id);
  assert.equal(layout.version, grid.VERSION);
  assert.equal(by('timetable').h, grid.LEGACY_HEIGHTS.timetable);
  assert.equal(by('kip-companion').h, grid.LEGACY_HEIGHTS['kip-companion']);
  assert.equal(by('sticky-note-a1').h, 4, 'cards that already had a fixed height keep it');
  assert.equal(by('sticky-note-a1').y, grid.LEGACY_HEIGHTS.timetable, 'cards below make room');
  assert.ok(layout.breakpoints.lg.every((a) => layout.breakpoints.lg.every((b) => !grid.collides(a, b))));
  // Once saved as version 2, user sizes are kept as they are.
  store.save({ ...layout, breakpoints: { lg: layout.breakpoints.lg.map((it) => ({ ...it, h: 4 })) } }, { expectedRevision: store.get().revision });
  assert.ok(store.get().layout.breakpoints.lg.every((it) => it.h === 4));

  const items = grid.compact(grid.formerDefaultLayout().breakpoints.lg, 12);
  assert.equal(grid.sameLayout(items, items.map((it) => ({ ...it }))), true);
  assert.equal(grid.sameLayout(items, grid.resizeItem(items, 'quick-tasks', { w: 1, h: 1 }, 12, { w: 4, h: 13 })), true, 'a resize stopped at the minimum changes nothing');
  assert.equal(grid.sameLayout(items, grid.moveItem(items, 'quick-tasks', { x: 0, y: 0 }, 12)), false);
});

test('the default layout fits: no overlaps and every card at or above its minimum', () => {
  const lg = grid.defaultLayout().breakpoints.lg;
  assert.deepEqual(grid.compact(lg, 12), [...lg].sort((a, b) => a.y - b.y || a.x - b.x), 'already compact');
  const dir = path.join(__dirname, '../../src/renderer/features/today/widgets');
  const source = fs.readdirSync(dir).filter((f) => f.endsWith('.js')).map((f) => fs.readFileSync(path.join(dir, f), 'utf8'));
  for (const it of lg) {
    const min = source.find((s) => s.includes(`id: '${it.widget}'`)).match(/minSize: \{ w: (\d+), h: (\d+) \}/);
    assert.ok(it.w >= Number(min[1]) && it.h >= Number(min[2]), it.widget);
  }
});

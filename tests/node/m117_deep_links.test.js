'use strict';

// polykit:// links: what they can say, what needs the person's yes, and what the addon gets.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { createDeepLinks, parseLink, linksFromArgv, linksAllowed, forgetLinks } = require('../../src/main/deepLinks');
const { filesFromArgv } = require('../../src/main/openFiles');

test('links are parsed strictly', () => {
  assert.deepEqual(parseLink('polykit://open/deck/deck_abc'), { type: 'open', target: { kind: 'deck', id: 'deck_abc' } });
  assert.deepEqual(parseLink('polykit://open/card/deck_abc#card_1').target, { kind: 'card', id: 'deck_abc', anchor: 'card_1' });
  assert.deepEqual(parseLink('polykit://addon/demo/add/item?url=https%3A%2F%2Fx.test&n=1'), {
    type: 'addon', addonId: 'demo', path: 'add/item', query: { url: 'https://x.test', n: '1' },
  });
  for (const bad of ['https://open/deck/x', 'polykit://open/file/x', 'polykit://open/deck/a/b', 'polykit://open/deck/%2E%2E%2Fx',
    'polykit://addon/Bad_Id/x', 'polykit://run/anything', `polykit://addon/demo/${'a'.repeat(3000)}`, 'nonsense']) {
    assert.equal(parseLink(bad), null, bad);
  }
  const argv = ['PolyKit.exe', '--flag', 'polykit://addon/demo/x.pkaddon'];
  assert.deepEqual(linksFromArgv(argv), ['polykit://addon/demo/x.pkaddon']);
  assert.deepEqual(filesFromArgv(argv), [], 'a link is never treated as a file to open');
});

test('an addon link runs only after a yes, unless that addon is always allowed', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-links-'));
  const got = [];
  const sent = [];
  const links = createDeepLinks({ dataDir, handlerFor: (id) => (id === 'demo' ? { name: 'Demo', handle: (r) => got.push(r) } : null) });
  links.connect({ send: (m) => sent.push(m) });
  links.add('polykit://addon/demo/first?a=1'); // before the page listens
  const [ask] = links.ready();
  assert.equal(ask.type, 'confirm');
  assert.equal(got.length, 0);
  assert.equal(links.answer(ask.token, false, false), false);
  assert.equal(links.answer(ask.token, true, false), false, 'a token answers once');
  links.add('polykit://addon/demo/second?a=2');
  assert.equal(links.answer(sent.at(-1).token, true, true), true);
  links.add('polykit://addon/demo/third');
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(got, [{ path: 'second', query: { a: '2' } }, { path: 'third', query: {} }]);
  links.add('polykit://addon/absent/x');
  assert.equal(sent.at(-1).type, 'notice');
  links.add('polykit://nope');
  assert.equal(sent.at(-1).type, 'notice');
});

test('a link waits for the page and for addons still starting, and a slash cannot hide in it', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-links-wait-'));
  const sent = [];
  let starting = true;
  let handler = null;
  const links = createDeepLinks({ dataDir, handlerFor: () => handler, starting: () => starting });
  links.connect({ send: (m) => sent.push(m) });
  assert.deepEqual(links.ready(), []);
  links.add('polykit://addon/demo/early');
  assert.equal(sent.length, 0, 'the addon has not started yet');
  handler = { name: 'Demo', handle: () => {} };
  starting = false;
  links.flush();
  assert.equal(sent.at(-1).type, 'confirm');

  links.pageGone(); // the window closed or is reloading
  links.add('polykit://open/deck/deck_1');
  assert.equal(sent.length, 1);
  assert.equal(links.ready()[0].type, 'open');

  assert.equal(parseLink('polykit://addon/demo/a%2F..%2Fb'), null);
  assert.equal(parseLink('polykit://addon/demo/a%5C..'), null);
});

test('always-allowed links are listed, can be revoked and are forgotten with the addon', () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-links-revoke-'));
  const links = createDeepLinks({ dataDir, handlerFor: () => ({ name: 'Demo', handle: () => {} }) });
  links.connect({ send: () => {} });
  links.ready();
  const sent = [];
  links.connect({ send: (m) => sent.push(m) });
  links.add('polykit://addon/demo/x');
  links.answer(sent[0].token, true, true);
  assert.deepEqual(linksAllowed(dataDir), ['demo']);
  forgetLinks(dataDir, 'demo');
  assert.deepEqual(linksAllowed(dataDir), []);
});

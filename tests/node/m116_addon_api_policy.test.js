'use strict';

// The compatibility promise (Help → Addons → Compatibility): a stable addon API member is never removed or given a
// different signature. tests/shared/snapshots/addon_api.json holds every released member.
//
// UPDATE_SNAPSHOTS=1 records new members. It does not accept a removed or changed stable one: for that, a release
// that means to break addons sets ALLOW_BREAKING_ADDON_API=1 as well and says so in its release notes.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { CONTEXTS } = require('../../scripts/addon-skill/apiCatalog');
const { APP_CORE_VERSION } = require('../../src/services/appVersion');

const FILE = path.join(__dirname, '..', 'shared', 'snapshots', 'addon_api.json');
const VERSION_RE = /^\d+\.\d+\.\d+$/;

const current = () => Object.fromEntries(Object.entries(CONTEXTS).map(([context, members]) => [
  context,
  Object.fromEntries([...members].sort((a, b) => a.path.localeCompare(b.path)).map((m) => [m.path, {
    ts: m.ts, stability: m.stability, since: m.since, ...(m.deprecated ? { deprecated: m.deprecated } : {}),
  }])),
]));

/** The signature `next` without the option keys (`; name?: type`) that `old` does not have: a new one breaks nobody. */
const withoutNewOptions = (next, old) => next.replace(/; (\w+)\?: [^;{}()]+?(?=;| })/g, (part, key) => (new RegExp(`[ {]${key}\\??:`).test(old) ? part : ''));

/** What would break an addon built for `before`. */
function breaking(before, now) {
  const out = [];
  for (const [context, members] of Object.entries(before)) {
    for (const [member, old] of Object.entries(members)) {
      if (old.stability !== 'stable') continue;
      const next = now[context]?.[member];
      if (!next) out.push(`${context}: ${member} was removed`);
      else if (next.ts !== old.ts && withoutNewOptions(next.ts, old.ts) !== old.ts) out.push(`${context}: ${member} changed\n    was ${old.ts}\n    now ${next.ts}`);
      else if (next.stability !== 'stable') out.push(`${context}: ${member} is no longer stable`);
      else if (next.since !== old.since) out.push(`${context}: ${member} says since ${next.since}, it was ${old.since}`);
    }
  }
  return out;
}

test('every member says how stable it is and which PolyKit added it', () => {
  for (const [context, members] of Object.entries(CONTEXTS)) {
    for (const m of members) {
      assert.ok(['stable', 'unstable'].includes(m.stability), `${context} ${m.path}: stability`);
      assert.match(m.since, VERSION_RE, `${context} ${m.path}: since`);
    }
  }
});

test('no stable addon API member was removed or changed', () => {
  const now = current();
  const exists = fs.existsSync(FILE);
  const before = exists ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : {};
  if (process.env.ALLOW_BREAKING_ADDON_API !== '1') {
    assert.deepEqual(breaking(before, now), [], 'These changes break addons built for an earlier PolyKit. Keep the old member (mark it deprecated) and add a new one.');
  }
  if (process.env.UPDATE_SNAPSHOTS === '1') fs.writeFileSync(FILE, `${JSON.stringify(now, null, 2)}\n`);
  else assert.deepEqual(now, before, 'The addon API changed. Record it with: UPDATE_SNAPSHOTS=1 npm test');
});

test('the policy notices a removed or re-typed member', () => {
  const before = { main: { 'api.a': { ts: 'a(): void;', stability: 'stable', since: '3.1.0' }, 'api.b': { ts: 'b(): void;', stability: 'unstable', since: '3.2.0' } } };
  assert.equal(breaking(before, { main: {} }).length, 1);
  assert.equal(breaking(before, { main: { 'api.a': { ts: 'a(x: string): void;', stability: 'stable', since: '3.1.0' } } }).length, 1);
  assert.deepEqual(breaking(before, { main: { 'api.a': before.main['api.a'] } }), []);
  const options = (ts) => ({ main: { 'api.c': { ts, stability: 'stable', since: '3.1.0' } } });
  const old = options("c(o: { a: string; b?: 'x' | 'y' }): void;");
  assert.deepEqual(breaking(old, options("c(o: { a: string; b?: 'x' | 'y'; d?: string }): void;")), [], 'one more thing an addon may give');
  for (const ts of ["c(o: { a: string; b?: 'x' | 'y'; d: string }): void;", "c(o: { a: string; b?: 'x' }): void;", 'c(o: { a: string }): void;', "c(o: { a: string; b?: 'x' | 'y'; d?: string }): string;"]) assert.equal(breaking(old, options(ts)).length, 1, ts);
});

test('nothing claims to be newer than this PolyKit', () => {
  const [major, minor] = APP_CORE_VERSION.split('.').map(Number);
  for (const members of Object.values(CONTEXTS)) {
    for (const m of members) {
      const [a, b] = m.since.split('.').map(Number);
      assert.ok(a < major || (a === major && b <= minor), `${m.path} says since ${m.since}, this is ${APP_CORE_VERSION}`);
    }
  }
});

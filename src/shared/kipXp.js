// Kip's XP and level. XP is counted from what is there now (reviews, finished tasks, ...), but some of that goes away:
// focus rounds are counted per day, finished tasks can be deleted, a streak ends. The ledger (companion.json `earned`)
// keeps those, so XP a person earned stays earned.
//
// The same person may use PolyKit on several computers. What was earned on each is a "table", and joinTables() puts any
// number of them together in any order, as often as you like, without counting anything twice:
//   { past: { focus, cleared, reviews, addons },          what there was before ledgers had an id: the highest counts
//     sources: { <id>: { focus, reviews, addons } },      what each ledger counted since: these add up
//     done: [task], same: { task: task | '' },            finished tasks, by a short name; `same` says two are one
//     best: { streak, submitted: { <platform>: n } }, xp, celebrated }                            the highest counts
// companion.json `elsewhere` is the table of the other computers. Pure.
(function (root) {
  'use strict';

  const MAX_LEVEL = 50;
  const MAX_DONE = 20000;
  const count = (v) => Math.max(0, Math.floor(Number(v) || 0));
  const plain = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
  const counts = (map) => Object.fromEntries(Object.entries(plain(map)).map(([k, n]) => [k, count(n)]).filter(([, n]) => n));

  /** A task's id as the ledger names it: 8 letters and digits. */
  function nameOf(id) {
    let a = 0xdeadbeef;
    let b = 0x41c6ce57;
    for (const ch of String(id)) {
      const c = ch.codePointAt(0);
      a = Math.imul(a ^ c, 2654435761);
      b = Math.imul(b ^ c, 1597334677);
    }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36).padStart(8, '0').slice(-8);
  }

  const makeId = (rng = Math.random) => Array.from({ length: 10 }, () => Math.floor(rng() * 36).toString(36)).join('');

  /** The ledger with an id. An older one had none: what it says becomes the past, except today's focus rounds. */
  function open(ledger, { day, addonXp, rng }) {
    const l = plain(ledger);
    if (l.id) return l;
    const sameDay = l.day === day;
    return {
      id: makeId(rng),
      day,
      focusToday: sameDay ? count(l.focusToday) : 0,
      focusBefore: 0,
      reviews: 0,
      start: { addons: counts(addonXp), focus: { day, n: 0 } },
      past: { focus: count(l.focusBefore) + (sameDay ? 0 : count(l.focusToday)), cleared: count(l.tasksCleared), addons: counts(addonXp) },
      done: [],
      same: {},
      best: {},
    };
  }

  /**
   * The ledger with what is there now. `day` is today, `focusToday` the focus rounds of today, `logged` all reviews
   * there are and `ownReviews` those made here (undefined until they are loaded), `done` the finished tasks, `handedIn` those that count as coursework.
   */
  function record(ledger, { day, focusToday, logged, ownReviews, done = [], handedIn = [], streakDays, submitted, addonXp, rng }) {
    const l = open(ledger, { day, addonXp, rng });
    // An addon that was removed and is back begins at nothing again.
    const start = { ...l.start, addons: counts(Object.fromEntries(Object.entries(plain(l.start?.addons)).map(([id, n]) => [id, Math.min(n, count(addonXp?.[id]))]))) };
    const past = { ...l.past };
    if (!start.focus) start.focus = { day, n: count(focusToday) }; // begun anew in the middle of a day
    const today = Math.max(0, count(focusToday) - (start.focus.day === day ? start.focus.n : 0));
    const sameDay = l.day === day;
    let { reviews } = l;
    if (ownReviews !== undefined) {
      if (start.reviews === undefined) {
        start.reviews = count(ownReviews);
        if (l.past) past.reviews = Math.max(start.reviews, count(logged));
      }
      reviews = Math.max(count(reviews), count(ownReviews) - start.reviews);
    }
    const known = new Set(l.done);
    for (const id of done) if (known.size < MAX_DONE) known.add(nameOf(id));
    const same = { ...l.same };
    for (const id of handedIn) if (known.has(nameOf(id))) same[nameOf(id)] = '';
    return {
      id: l.id,
      day,
      focusToday: sameDay ? Math.max(count(l.focusToday), today) : today,
      focusBefore: count(l.focusBefore) + (sameDay ? 0 : count(l.focusToday)),
      reviews: count(reviews),
      start,
      ...(l.past ? { past } : {}),
      done: [...known].sort(),
      same,
      best: joinTables(plain(l.best), { streak: count(streakDays), submitted: counts(submitted) }),
    };
  }

  /** What was earned here, as a table: { xp, celebrated, addonXp } are the other fields of companion.json. */
  function tableOf(ledger, { xp = 0, celebrated = 0, addonXp = {} } = {}) {
    const l = plain(ledger);
    const own = { focus: count(l.focusBefore) + count(l.focusToday), reviews: count(l.reviews), addons: {} };
    for (const [id, n] of Object.entries(counts(addonXp))) if (n > count(l.start?.addons?.[id])) own.addons[id] = n - count(l.start?.addons?.[id]);
    const any = own.focus || own.reviews || Object.keys(own.addons).length;
    return tidy({ past: l.past, sources: l.id && any ? { [l.id]: own } : {}, done: l.done, same: l.same, best: l.best, xp: count(xp), celebrated: count(celebrated) });
  }

  /** Without what says nothing, so two tables that count the same are the same. */
  function tidy(value) {
    if (Array.isArray(value)) return [...new Set(value)].sort();
    if (!value || typeof value !== 'object') return value;
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, tidy(v)])
      .filter(([, v]) => v !== undefined && v !== null && v !== 0 && (typeof v !== 'object' || Object.keys(v).length)).sort(([a], [b]) => (a < b ? -1 : 1)));
  }

  /** Two tables as one: numbers become the higher one, lists hold what either has. */
  function joinTables(a, b) {
    if (a === undefined || a === null) return tidy(b);
    if (b === undefined || b === null) return tidy(a);
    if (Array.isArray(a) && Array.isArray(b)) return tidy([...a, ...b]);
    if (typeof a === 'number' && typeof b === 'number') return Math.max(a, b);
    if (typeof a === 'string' && typeof b === 'string') return a < b ? a : b;
    if (typeof a !== typeof b || Array.isArray(a) !== Array.isArray(b)) return tidy(a);
    return tidy(Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].map((k) => [k, joinTables(a[k], b[k])])));
  }

  /** How many different tasks are finished. `open`: tasks that are here and not finished (any more). */
  function tasksDone(table, open = []) {
    const same = plain(table.same);
    const away = new Set(open.map(nameOf));
    const found = new Set();
    for (const name of table.done || []) {
      let at = name;
      for (let i = 0; i < 5 && at && !away.has(at) && same[at] !== undefined && same[at] !== at; i += 1) at = same[at];
      if (at && !away.has(at) && !away.has(name)) found.add(at);
    }
    return found.size;
  }

  /** `floor` is the XP Kip already had: a lost streak or a disconnected LMS never takes any away. */
  function total({ open = [], table = {}, floor = 0 }) {
    const past = plain(table.past);
    const sources = Object.values(plain(table.sources));
    const all = (f) => count(past[f]) + sources.reduce((sum, s) => sum + count(s[f]), 0);
    const addons = [past.addons, ...sources.map((s) => s.addons)].flatMap((m) => Object.values(plain(m))).reduce((sum, n) => sum + count(n), 0);
    const handedIn = Object.values(plain(table.best?.submitted)).reduce((sum, n) => sum + count(n), 0);
    const xp = all('reviews') * 10 + (tasksDone(table, open) + count(past.cleared)) * 25 + handedIn * 35
      + count(table.best?.streak) * 15 + all('focus') * 25 + addons;
    return Math.max(xp, count(floor), count(table.xp));
  }

  /**
   * companion.json for a copy that goes on by itself (a restored backup, a copied folder): what its ledger counted stays
   * under the old id, where the copy it came from goes on, and from here a new one counts from nothing.
   */
  function renew(state, rng = Math.random) {
    const s = plain(state);
    if (!s.earned?.id) return s;
    return {
      ...s,
      elsewhere: joinTables(s.elsewhere, tableOf(s.earned, { xp: s.xp, celebrated: s.celebratedLevel, addonXp: s.addonXp })),
      earned: fresh(s, rng),
    };
  }
  const fresh = (s, rng) => ({ id: makeId(rng), day: '', focusToday: 0, focusBefore: 0, reviews: 0, start: { addons: counts(s.addonXp) }, done: [], same: {}, best: {} });

  /** companion.json with this table and nothing else: what Kip earned here before no longer counts. */
  function replaced(state, table, rng = Math.random) {
    const s = plain(state);
    const xp = count(table?.xp);
    return { ...s, elsewhere: tidy(plain(table)), earned: fresh(s, rng), xp, level: levelOf(xp), celebratedLevel: count(table?.celebrated) || levelOf(xp) };
  }

  /** XP at which a level starts: 0, 80, 240, 480, ... */
  const startOf = (level) => 40 * level * (level - 1);

  function levelOf(xp) {
    let level = 1;
    while (level < MAX_LEVEL && xp >= startOf(level + 1)) level += 1;
    return level;
  }

  const api = Object.freeze({ nameOf, record, tableOf, joinTables, tasksDone, total, renew, replaced, startOf, levelOf });
  root.PolyKitKipXp = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

'use strict';

// Reads the events out of an .ics calendar: a subscribed feed or an imported file. Repeating events (RRULE, RDATE,
// EXDATE and single dates that were moved or cancelled) come out as one event per date, and times written for a time
// zone (TZID, by IANA name or by the file's own VTIMEZONE, as Outlook does it) come out as the moment they are.
//
// A "wall" time is what the clock in the event's own zone shows, held as Date.UTC milliseconds so that adding a day or a
// week never meets a clock change. Only toInstant() turns one into a moment.

const DAY_MS = 86400000;
const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const MAX_PERIODS = 20000;

function unescapeIcsText(val) {
  return String(val || '').replace(/\\([nN,;\\])/g, (_, c) => (c === 'n' || c === 'N' ? '\n' : c));
}

/** "DTSTART;TZID="(UTC+03:00) Kuwait":2027…" → { name, params, value }. A colon inside quotes does not end the name. */
function readLine(line) {
  let at = -1;
  for (let i = 0, quoted = false; i < line.length && at < 0; i++) {
    if (line[i] === '"') quoted = !quoted;
    else if (line[i] === ':' && !quoted) at = i;
  }
  if (at < 0) at = line.indexOf(':');
  if (at <= 0) return null;
  const [, name, rest] = /^([^;]*)(.*)$/.exec(line.slice(0, at));
  const params = {};
  for (const [, key, value] of rest.matchAll(/;([^=;]+)=("[^"]*"|[^;]*)/g)) params[key.toUpperCase()] = value.replace(/^"|"$/g, '');
  return { name: name.trim().toUpperCase(), params, value: line.slice(at + 1) };
}

/** A date or date-time value → { wall, dateOnly, utc }, or null. */
function readTime(value) {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/i.exec(String(value || '').trim());
  if (m) return { wall: Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)), dateOnly: !m[4], utc: Boolean(m[7]) };
  const other = new Date(String(value || '').trim());
  return Number.isNaN(other.getTime()) ? null : { wall: other.getTime(), dateOnly: false, utc: true };
}

/** PT1H30M, P1D, P2W → milliseconds, or null. */
function readDuration(value) {
  const m = /^\+?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/i.exec(String(value || '').trim());
  if (!m) return null;
  const [w, d, h, min, s] = m.slice(1).map((n) => Number(n || 0));
  return (((w * 7 + d) * 24 + h) * 60 + min) * 60000 + s * 1000;
}

function readRule(text) {
  const part = {};
  for (const item of String(text || '').split(';')) {
    const [key, value] = item.split('=');
    if (value) part[key.trim().toUpperCase()] = value.trim().toUpperCase();
  }
  const numbers = (key) => (part[key] || '').split(',').map(Number).filter((n) => Number.isInteger(n) && n !== 0);
  return {
    freq: part.FREQ || '',
    interval: Math.max(1, Math.floor(Number(part.INTERVAL)) || 1),
    count: Math.floor(Number(part.COUNT)) || 0,
    until: part.UNTIL ? readTime(part.UNTIL) : null,
    days: (part.BYDAY || '').split(',').map((d) => /^([+-]?\d+)?(SU|MO|TU|WE|TH|FR|SA)$/.exec(d.trim())).filter(Boolean)
      .map((m) => ({ nth: Number(m[1] || 0), dow: DAYS.indexOf(m[2]) })),
    monthDays: numbers('BYMONTHDAY'),
    months: numbers('BYMONTH'),
    positions: numbers('BYSETPOS'),
    weekStart: Math.max(0, DAYS.indexOf(part.WKST || 'MO')),
  };
}

const dowOf = (wall) => new Date(wall).getUTCDay();
const dayOfMonth = (wall) => new Date(wall).getUTCDate();
const monthOf = (wall) => new Date(wall).getUTCMonth() + 1;

/** The days (midnight, wall) a rule picks in one month. */
function daysInMonth(rule, year, month, ownDay) {
  const first = Date.UTC(year, month, 1);
  const length = dayOfMonth(Date.UTC(year, month + 1, 0));
  const all = Array.from({ length }, (_, i) => first + i * DAY_MS);
  const fromEnd = (n) => (n < 0 ? length + n + 1 : n);
  if (!rule.days.length) return all.filter((d) => (rule.monthDays.length ? rule.monthDays.some((n) => fromEnd(n) === dayOfMonth(d)) : dayOfMonth(d) === ownDay));
  return all.filter((d) => rule.days.some(({ nth, dow }) => {
    if (dowOf(d) !== dow) return false;
    const n = Math.ceil(dayOfMonth(d) / 7);
    return !nth || (nth > 0 ? n === nth : Math.ceil((length - dayOfMonth(d) + 1) / 7) === -nth);
  }) && (!rule.monthDays.length || rule.monthDays.some((n) => fromEnd(n) === dayOfMonth(d))));
}

/** The days one step of the rule covers: a day, a week, a month or a year, `k` intervals after the first. */
function daysOfPeriod(rule, startDay, k) {
  const step = k * rule.interval;
  const start = new Date(startDay);
  const inMonth = (d) => !rule.months.length || rule.months.includes(monthOf(d));
  if (rule.freq === 'DAILY') {
    const d = startDay + step * DAY_MS;
    const last = dayOfMonth(Date.UTC(new Date(d).getUTCFullYear(), monthOf(d), 0));
    const fits = (!rule.days.length || rule.days.some((x) => x.dow === dowOf(d)))
      && (!rule.monthDays.length || rule.monthDays.some((n) => (n < 0 ? last + n + 1 : n) === dayOfMonth(d)));
    return fits && inMonth(d) ? [d] : [];
  }
  if (rule.freq === 'WEEKLY') {
    const week = startDay - ((dowOf(startDay) - rule.weekStart + 7) % 7) * DAY_MS + step * 7 * DAY_MS;
    const dows = rule.days.length ? rule.days.map((x) => x.dow) : [dowOf(startDay)];
    return Array.from({ length: 7 }, (_, i) => week + i * DAY_MS).filter((d) => dows.includes(dowOf(d)) && inMonth(d));
  }
  if (rule.freq === 'MONTHLY') {
    return daysInMonth(rule, start.getUTCFullYear(), start.getUTCMonth() + step, start.getUTCDate()).filter(inMonth);
  }
  if (rule.freq === 'YEARLY') {
    const months = rule.months.length ? rule.months : [start.getUTCMonth() + 1];
    return months.flatMap((m) => daysInMonth(rule, start.getUTCFullYear() + step, m - 1, start.getUTCDate()));
  }
  return [];
}

const PERIOD_DAYS = { DAILY: 1, WEEKLY: 7, MONTHLY: 28, YEARLY: 365 };

/** The wall times a rule gives up to `to`, the first one included. Those before `from` may be left out. */
function expandRule(rule, start, from, to, isPastEnd = () => false) {
  const startDay = Math.floor(start / DAY_MS) * DAY_MS;
  const time = start - startDay;
  const out = [start];
  if (!PERIOD_DAYS[rule.freq] || isPastEnd(start)) return isPastEnd(start) ? [] : out;
  let count = 1;
  // Without a count, the years before the window can be skipped; months and years are longer than PERIOD_DAYS, so this never skips too far.
  const longest = { DAILY: 1, WEEKLY: 7, MONTHLY: 31, YEARLY: 366 }[rule.freq] * rule.interval;
  const first = rule.count ? 0 : Math.max(0, Math.floor((from - start) / DAY_MS / longest) - 2);
  for (let k = first; k < first + MAX_PERIODS; k++) {
    if (startDay + (k - 1) * rule.interval * PERIOD_DAYS[rule.freq] * DAY_MS > to) break;
    let days = daysOfPeriod(rule, startDay, k).sort((a, b) => a - b);
    if (rule.positions.length) days = days.filter((_, i) => rule.positions.includes(i + 1) || rule.positions.includes(i - days.length));
    for (const day of days) {
      const wall = day + time;
      if (wall <= start) continue;
      if (rule.count && count >= rule.count) return out;
      if (isPastEnd(wall)) return out;
      count += 1;
      if (wall <= to) out.push(wall);
    }
  }
  return out;
}

const formatters = new Map();
/** What `zone` (an IANA name) is ahead of UTC at a moment, in milliseconds; null for a name the system does not know. */
function ianaOffset(zone, instant) {
  if (!formatters.has(zone)) {
    try {
      formatters.set(zone, new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }));
    } catch {
      formatters.set(zone, null);
    }
  }
  const format = formatters.get(zone);
  if (!format) return null;
  const p = Object.fromEntries(format.formatToParts(new Date(instant)).map(({ type, value }) => [type, Number(value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(instant / 1000) * 1000;
}

/** A VTIMEZONE's offset at a wall time: that of the change (to summer or winter time) that came last before it. */
function ownOffset(changes, wall) {
  const last = { at: -Infinity, offset: null };
  for (const change of changes) {
    const near = change.rule ? expandRule(change.rule, change.start, wall - 800 * DAY_MS, wall, (w) => Boolean(change.rule.until) && w > change.rule.until.wall + DAY_MS) : [change.start];
    for (const at of [...near, ...change.dates]) if (at <= wall && at > last.at) Object.assign(last, { at, offset: change.offset });
  }
  return last.offset ?? changes[0]?.before ?? null;
}

function toInstant(wall, zone, zones) {
  if (zone === 'UTC') return wall;
  // "/example.org/20210210_1/Europe/Istanbul" ends in the IANA name.
  const iana = zone.includes('/') ? zone.split('/').filter(Boolean).slice(/\/America\/(?:Argentina|Indiana|Kentucky|North_Dakota)\//.test(`/${zone}/`) ? -3 : -2).join('/') : zone;
  if (zone && (zone.includes('/') || !zones.has(zone))) {
    const guess = ianaOffset(iana, wall);
    if (guess !== null) return wall - ianaOffset(iana, wall - guess);
  }
  const own = zones.has(zone) ? ownOffset(zones.get(zone), wall) : null;
  if (own !== null) return wall - own;
  const d = new Date(wall); // no zone, or one nobody knows: the clock of this computer
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()).getTime();
}

const readOffset = (value) => {
  const m = /^([+-])(\d{2})(\d{2})(\d{2})?$/.exec(String(value || '').trim());
  return m ? (m[1] === '-' ? -1 : 1) * ((+m[2] * 60 + +m[3]) * 60 + +(m[4] || 0)) * 1000 : null;
};

/** The file as [{ name, lines, children }]: each BEGIN…END block with its own lines. */
function readBlocks(text) {
  const root = { name: '', lines: [], children: [] };
  const open = [root];
  for (const raw of String(text || '').replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n')) {
    const line = readLine(raw.trim());
    if (!line) continue;
    const top = open[open.length - 1];
    if (line.name === 'BEGIN') {
      const block = { name: line.value.trim().toUpperCase(), lines: [], children: [] };
      top.children.push(block);
      open.push(block);
    } else if (line.name === 'END') {
      const at = open.findLastIndex((b) => b.name === line.value.trim().toUpperCase());
      if (at > 0) open.length = at;
    } else top.lines.push(line);
  }
  return root;
}

const allBlocks = (block, name) => block.children.flatMap((b) => [...(b.name === name ? [b] : []), ...allBlocks(b, name)]);

function readZones(root) {
  const zones = new Map();
  for (const block of allBlocks(root, 'VTIMEZONE')) {
    const id = block.lines.find((l) => l.name === 'TZID')?.value.trim();
    const changes = block.children.map((change) => {
      const get = (name) => change.lines.find((l) => l.name === name)?.value;
      return {
        start: readTime(get('DTSTART'))?.wall,
        offset: readOffset(get('TZOFFSETTO')),
        before: readOffset(get('TZOFFSETFROM')),
        rule: get('RRULE') ? readRule(get('RRULE')) : null,
        dates: change.lines.filter((l) => l.name === 'RDATE').flatMap((l) => l.value.split(',')).map((v) => readTime(v)?.wall).filter(Number.isFinite),
      };
    }).filter((c) => Number.isFinite(c.start) && c.offset !== null).sort((a, b) => a.start - b.start);
    if (id && changes.length) zones.set(id, changes);
  }
  return zones;
}

function readEvent(block, zones) {
  const event = { uid: '', title: '', location: '', description: '', start: null, end: null, duration: null, rule: null, dates: [], skipped: [], moved: null, cancelled: false };
  const zoneOf = (line, time) => (time.utc ? 'UTC' : line.params.TZID || '');
  const times = (line) => line.value.split(',').map((v) => ({ line, time: readTime(v.split('/')[0]) })).filter((t) => t.time);
  const instant = ({ line, time }) => toInstant(time.wall, zoneOf(line, time), zones);
  for (const line of block.lines) {
    if (line.name === 'UID') event.uid = line.value.trim();
    else if (line.name === 'SUMMARY') event.title = unescapeIcsText(line.value);
    else if (line.name === 'LOCATION') event.location = unescapeIcsText(line.value);
    else if (line.name === 'DESCRIPTION') event.description = unescapeIcsText(line.value);
    else if (line.name === 'STATUS') event.cancelled = /^cancelled$/i.test(line.value.trim());
    else if (line.name === 'RRULE') event.rule = readRule(line.value);
    else if (line.name === 'DURATION') event.duration = readDuration(line.value);
    else if (line.name === 'RDATE') event.dates.push(...times(line).map((t) => t.time.wall));
    else if (line.name === 'EXDATE') event.skipped.push(...times(line).map((t) => ({ at: instant(t), day: t.time.dateOnly ? t.time.wall : null })));
    else if (line.name === 'RECURRENCE-ID') event.moved = times(line).map((t) => ({ at: instant(t), day: t.time.dateOnly ? t.time.wall : null }))[0] || null;
    else if (line.name === 'DTSTART' || line.name === 'DTEND') {
      const time = readTime(line.value);
      if (time) event[line.name === 'DTSTART' ? 'start' : 'end'] = { ...time, zone: zoneOf(line, time) };
    }
  }
  return event;
}

function parseIcsEvents(icsText, { daysAhead = 30, daysBack = 1, now = new Date() } = {}) {
  const root = readBlocks(icsText);
  const zones = readZones(root);
  const events = allBlocks(root, 'VEVENT').map((block) => readEvent(block, zones)).filter((e) => e.start);
  const from = now.getTime() - daysBack * DAY_MS;
  const to = now.getTime() + daysAhead * DAY_MS;
  // One date of a repeating event that was moved, changed or cancelled is an event of its own; the rule skips that date.
  const movedOf = new Map();
  for (const e of events) if (e.moved && e.uid) movedOf.set(e.uid, [...(movedOf.get(e.uid) || []), e.moved]);

  const out = [];
  for (const e of events) {
    if (!e.title || e.cancelled) continue;
    const { wall, zone, dateOnly } = e.start;
    const repeats = !e.moved && (e.rule || e.dates.length);
    const until = e.rule?.until;
    const isPastEnd = (w) => Boolean(until) && (until.utc ? toInstant(w, zone, zones) > until.wall : w > until.wall + (until.dateOnly ? DAY_MS - 1 : 0));
    const walls = e.moved || !e.rule ? [wall] : expandRule(e.rule, wall, from - 2 * DAY_MS, to + 2 * DAY_MS, isPastEnd);
    const skipped = repeats ? [...e.skipped, ...(movedOf.get(e.uid) || [])] : [];
    const length = e.end ? toInstant(e.end.wall, e.end.zone, zones) - toInstant(wall, zone, zones) : e.duration;
    for (const w of new Set(repeats ? [...walls, ...e.dates] : walls)) {
      const at = toInstant(w, zone, zones);
      if (skipped.some((s) => s.at === at || (s.day !== null && s.day === Math.floor(w / DAY_MS) * DAY_MS))) continue;
      // Days, not hours: an all-day event that crosses a clock change still ends at midnight.
      const end = length === null ? null : dateOnly ? toInstant(w + Math.round(length / DAY_MS) * DAY_MS, zone, zones) : at + length;
      if (at > to || (at < from && !(end > from))) continue; // one that has begun and goes on stays
      out.push({
        uid: e.uid,
        title: e.title,
        startIso: new Date(at).toISOString(),
        endIso: end === null ? null : new Date(end).toISOString(),
        allDay: dateOnly,
        location: e.location,
        description: e.description.slice(0, 280),
      });
    }
  }
  return out.sort((a, b) => (a.startIso < b.startIso ? -1 : a.startIso > b.startIso ? 1 : 0));
}

module.exports = { parseIcsEvents, unescapeIcsText };

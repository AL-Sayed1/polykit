const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');
const { APP_VERSION } = require('./appVersion');
const Repeat = require('../shared/repeat');

const USER_AGENT = `PolyKit/${APP_VERSION}`;

const FEED_CACHE = new Map();
const FEED_CACHE_TTL_MS = 60 * 60 * 1000;

function escapeIcsText(val) {
  return String(val || '')
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function unescapeIcsText(val) {
  return String(val || '')
    .replace(/\\n/gi, '\n')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\');
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function toIcsUtcStamp(date) {
  const d = date instanceof Date ? date : new Date(date);
  return (
    `${d.getUTCFullYear()}${pad2(d.getUTCMonth() + 1)}${pad2(d.getUTCDate())}` +
    `T${pad2(d.getUTCHours())}${pad2(d.getUTCMinutes())}${pad2(d.getUTCSeconds())}Z`
  );
}

/** The same moment on the clock on the wall, in whatever time zone the calendar is: what a repeating event needs. */
function toIcsLocalStamp(date) {
  return `${date.getFullYear()}${pad2(date.getMonth() + 1)}${pad2(date.getDate())}T${pad2(date.getHours())}${pad2(date.getMinutes())}00`;
}

function resolveEventTimes(event = {}) {
  // Accept dueEpoch (seconds), startIso, or dueDate (YYYY-MM-DD) + dueTime (HH:mm)
  let start = null;
  let allDay = false;

  if (event.dueEpoch && Number.isFinite(Number(event.dueEpoch))) {
    start = new Date(Number(event.dueEpoch) * 1000);
  } else if (event.startIso) {
    start = new Date(event.startIso);
  } else if (event.dueDate && /^\d{4}-\d{2}-\d{2}$/.test(String(event.dueDate).trim())) {
    const dateStr = String(event.dueDate).trim();
    const timeStr = String(event.dueTime || '').trim();
    if (/^\d{2}:\d{2}$/.test(timeStr)) {
      start = new Date(`${dateStr}T${timeStr}:00`);
    } else {
      // Default study block at 09:00 local if no time specified, or mark all-day
      start = new Date(`${dateStr}T09:00:00`);
    }
  } else {
    start = new Date(Date.now() + 3600 * 1000);
    start.setMinutes(0, 0, 0);
  }

  if (Number.isNaN(start.getTime())) {
    start = new Date(Date.now() + 3600 * 1000);
  }

  const durationMin = Number.isFinite(Number(event.durationMinutes)) && Number(event.durationMinutes) > 0
    ? Number(event.durationMinutes)
    : 60;
  const end = event.endIso ? new Date(event.endIso) : new Date(start.getTime() + durationMin * 60 * 1000);

  return { start, end, allDay };
}

function foldIcsLine(line) {
  const s = String(line || '');
  if (s.length <= 74) return s;
  const chunks = [];
  chunks.push(s.slice(0, 74));
  let i = 74;
  while (i < s.length) {
    chunks.push(` ${s.slice(i, i + 73)}`);
    i += 73;
  }
  return chunks.join('\r\n');
}

/** `repeat`: a repeating task is written with its rule. Otherwise every task is one event, on its own date. */
function buildIcsCalendar(events = [], calName = 'PolyKit Tasks', { repeat = false } = {}) {
  const list = Array.isArray(events) ? events : [events];
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//PolyKit//Student Toolkit//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(calName)}`,
  ];

  const stamp = toIcsUtcStamp(new Date());

  for (const ev of list) {
    if (!ev || !ev.title) continue;
    const { start, end } = resolveEventTimes(ev);
    const uid = ev.uid || `${crypto.randomBytes(8).toString('hex')}@polykit.local`;
    const titlePrefix = ev.courseCode ? `[${String(ev.courseCode).trim()}] ` : '';
    const summary = `${titlePrefix}${ev.title}`;
    const descParts = [];
    if (ev.notes) descParts.push(ev.notes);
    if (ev.url) descParts.push(`Link: ${ev.url}`);
    if (!descParts.length) descParts.push('Added from PolyKit');

    lines.push('BEGIN:VEVENT');
    lines.push(foldIcsLine(`UID:${uid}`));
    lines.push(`DTSTAMP:${stamp}`);
    const rule = repeat && ev.dueDate ? Repeat.rrule(ev.repeat) : '';
    const when = rule ? toIcsLocalStamp : toIcsUtcStamp;
    lines.push(`DTSTART:${when(start)}`);
    lines.push(`DTEND:${when(end)}`);
    if (rule) lines.push(foldIcsLine(`RRULE:${rule}`));
    lines.push(foldIcsLine(`SUMMARY:${escapeIcsText(summary)}`));
    lines.push(foldIcsLine(`DESCRIPTION:${escapeIcsText(descParts.join('\n'))}`));
    if (ev.courseCode) {
      lines.push(foldIcsLine(`CATEGORIES:${escapeIcsText(ev.courseCode)}`));
    }
    if (ev.location) {
      lines.push(foldIcsLine(`LOCATION:${escapeIcsText(ev.location)}`));
    }
    lines.push('BEGIN:VALARM');
    lines.push('TRIGGER:-PT30M');
    lines.push('ACTION:DISPLAY');
    lines.push(foldIcsLine(`DESCRIPTION:${escapeIcsText(summary)}`));
    lines.push('END:VALARM');
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return `${lines.join('\r\n')}\r\n`;
}

function buildOutlookWebComposeUrl(event = {}) {
  const { start, end } = resolveEventTimes(event);
  const titlePrefix = event.courseCode ? `[${String(event.courseCode).trim()}] ` : '';
  const subject = `${titlePrefix}${event.title || 'PolyKit Task'}`;
  const bodyParts = [];
  if (event.notes) bodyParts.push(event.notes);
  if (event.url) bodyParts.push(`Link: ${event.url}`);
  const params = new URLSearchParams({
    path: '/calendar/action/compose',
    rru: 'addevent',
    subject,
    startdt: start.toISOString(),
    enddt: end.toISOString(),
    body: bodyParts.join('\n') || 'Added from PolyKit',
  });
  if (event.location) {
    params.set('location', String(event.location));
  }
  return `https://outlook.office.com/calendar/0/deeplink/compose?${params.toString()}`;
}

function buildGoogleCalendarWebComposeUrl(event) {
  const { start, end } = resolveEventTimes(event);
  const titlePrefix = event.courseCode ? `[${String(event.courseCode).trim()}] ` : '';
  const text = `${titlePrefix}${event.title || 'PolyKit Task'}`;
  const detailsParts = [];
  if (event.notes) detailsParts.push(event.notes);
  if (event.url) detailsParts.push(`Link: ${event.url}`);
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text,
    dates: `${toIcsUtcStamp(start)}/${toIcsUtcStamp(end)}`,
    details: detailsParts.join('\n') || 'Added from PolyKit',
  });
  if (event.location) {
    params.set('location', String(event.location));
  }
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

function safeFilename(name, fallback = 'polykit-task.ics') {
  const base = String(name || fallback)
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  if (!base) return fallback;
  return base.toLowerCase().endsWith('.ics') ? base : `${base}.ics`;
}

async function openIcsInOutlookDesktop(icsContent, filename, { userDataDir, shell }) {
  const calDir = path.join(userDataDir, 'calendar');
  fs.mkdirSync(calDir, { recursive: true });
  const filePath = path.join(calDir, safeFilename(filename));
  fs.writeFileSync(filePath, icsContent, 'utf8');

  if (process.platform === 'darwin') {
    const openedViaOutlook = await new Promise((resolve) => {
      execFile('open', ['-a', 'Microsoft Outlook', filePath], (err) => {
        resolve(!err);
      });
    });
    if (openedViaOutlook) {
      return { success: true, filePath, app: 'Microsoft Outlook' };
    }
  }

  if (shell && typeof shell.openPath === 'function') {
    const errMsg = await shell.openPath(filePath);
    if (!errMsg) {
      return { success: true, filePath, app: 'Default Calendar / Outlook' };
    }
    return { success: false, filePath, message: errMsg };
  }

  return { success: true, filePath };
}

function parseIcsDateValue(rawVal) {
  const val = String(rawVal || '').trim();
  if (!val) return null;
  // Format: YYYYMMDDTHHMMSSZ
  let m = val.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/);
  if (m) {
    return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]));
  }
  // Format: YYYYMMDDTHHMMSS (floating/local)
  m = val.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})$/);
  if (m) {
    return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
  }
  // Format: YYYYMMDD (all-day)
  m = val.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (m) {
    return new Date(+m[1], +m[2] - 1, +m[3], 0, 0, 0);
  }
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? null : d;
}

function parseIcsEvents(icsText, { daysAhead = 30, daysBack = 1, now = new Date() } = {}) {
  const unfolded = String(icsText || '')
    .replace(/\r\n/g, '\n')
    .replace(/\n[ \t]/g, '');
  const lines = unfolded.split('\n');

  const events = [];
  let cur = null;
  let inAlarm = false;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line === 'BEGIN:VALARM') {
      inAlarm = true;
      continue;
    }
    if (line === 'END:VALARM') {
      inAlarm = false;
      continue;
    }
    if (inAlarm) continue;

    if (line === 'BEGIN:VEVENT') {
      cur = { uid: '', title: '', start: null, end: null, allDay: false, location: '', description: '' };
      continue;
    }
    if (line === 'END:VEVENT') {
      if (cur && cur.title && cur.start) {
        events.push(cur);
      }
      cur = null;
      continue;
    }
    if (!cur) continue;

    const colon = line.indexOf(':');
    if (colon <= 0) continue;
    const keyPart = line.slice(0, colon);
    const value = line.slice(colon + 1);
    const propName = keyPart.split(';')[0].toUpperCase();

    if (propName === 'UID') cur.uid = value;
    else if (propName === 'SUMMARY') cur.title = unescapeIcsText(value);
    else if (propName === 'LOCATION') cur.location = unescapeIcsText(value);
    else if (propName === 'DESCRIPTION') cur.description = unescapeIcsText(value);
    else if (propName === 'DTSTART') {
      cur.start = parseIcsDateValue(value);
      cur.allDay = /^\d{8}$/.test(value.trim());
    } else if (propName === 'DTEND') {
      cur.end = parseIcsDateValue(value);
    }
  }

  const startFloor = new Date(now.getTime() - daysBack * 24 * 3600 * 1000);
  const horizon = new Date(now.getTime() + daysAhead * 24 * 3600 * 1000);

  return events
    .filter((e) => e.start && e.start >= startFloor && e.start <= horizon)
    .sort((a, b) => a.start.getTime() - b.start.getTime())
    .map((e) => ({
      uid: e.uid,
      title: e.title,
      startIso: e.start.toISOString(),
      endIso: e.end ? e.end.toISOString() : null,
      allDay: e.allDay,
      location: e.location,
      description: e.description.slice(0, 280),
    }));
}

async function fetchOutlookFeedEvents(
  icsUrl,
  {
    force = false,
    daysAhead = 30,
    daysBack = 1,
    ttlMs = FEED_CACHE_TTL_MS,
    sourceLabel = 'Outlook Feed',
    subscriptionId = null,
    color = null,
  } = {}
) {
  const cleanUrl = String(icsUrl || '').trim().replace(/^webcal:\/\//i, 'https://');
  if (!/^https?:\/\//i.test(cleanUrl)) {
    throw new Error('Outlook ICS feed URL must start with https://, http://, or webcal://');
  }

  const cacheKey = `${cleanUrl}|${daysAhead}|${daysBack}`;
  const hit = FEED_CACHE.get(cacheKey);
  if (!force && hit && Date.now() - hit.ts < ttlMs) {
    return hit.events.map((ev) => ({
      ...ev,
      sourceLabel: sourceLabel || ev.sourceLabel,
      ...(subscriptionId ? { subscriptionId } : {}),
      ...(color ? { color } : {}),
    }));
  }

  const res = await fetch(cleanUrl, {
    headers: { 'User-Agent': USER_AGENT },
  });
  if (!res.ok) {
    throw new Error(`Outlook ICS feed returned HTTP ${res.status}`);
  }
  const text = await res.text();
  if (!/BEGIN:VCALENDAR/i.test(text)) {
    throw new Error('URL did not return a valid .ics calendar feed.');
  }
  const events = parseIcsEvents(text, { daysAhead, daysBack }).map((ev) => ({
    ...ev,
    source: 'outlook_ics',
    sourceLabel: sourceLabel || 'Outlook Feed',
    ...(subscriptionId ? { subscriptionId } : {}),
    ...(color ? { color } : {}),
  }));
  FEED_CACHE.set(cacheKey, { ts: Date.now(), events });
  return events;
}

/** What the last fetch of a feed found, without going to the network. Empty when it has not been fetched. */
function cachedFeedEvents(icsUrl) {
  const prefix = `${String(icsUrl || '').trim().replace(/^webcal:\/\//i, 'https://')}|`;
  const hits = [...FEED_CACHE.entries()].filter(([key]) => key.startsWith(prefix)).map(([, hit]) => hit);
  const latest = hits.sort((a, b) => b.ts - a.ts)[0];
  return latest ? structuredClone(latest.events) : [];
}

module.exports = {
  cachedFeedEvents,
  buildIcsCalendar,
  buildOutlookWebComposeUrl,
  buildGoogleCalendarWebComposeUrl,
  openIcsInOutlookDesktop,
  parseIcsEvents,
  fetchOutlookFeedEvents,
  escapeIcsText,
};

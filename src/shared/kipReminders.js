// Desktop Kip's utilities: what may be dropped on him, when to mention the next class, eye breaks and
// countdowns. Pure (no DOM, no fs), shared by the main process, the main window and his own page.
(function (root) {
  'use strict';

  const MAX_TEXT = 500;
  const COUNTDOWN_MINUTES = [5, 10, 15]; // the presets
  const MAX_COUNTDOWN_MIN = 180;
  const EYE_BREAK_SEC = 20 * 60;
  const CLASS_LEAD_MIN = 10;
  const MAX_SPEECH_MS = 10000; // no card of his stays up longer than this
  const DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
  const PATH_LIKE = [/^file:/i, /^[a-z]:[\\/]/i, /^\\\\/, /^~[\\/]/, /^\/(Users|home|root|var|etc|tmp|opt|mnt|media|private|Volumes|Applications|Library|System|usr)(\/|$)/];

  const noDashes = (s) => String(s == null ? '' : s).replace(/\s*[\u2013\u2014]\s*/g, ', ');

  /** One line of plain text, bounded. */
  function cleanText(value) {
    return typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, MAX_TEXT) : '';
  }

  /** Text or a web link dropped on Kip. Anything that looks like a file or a path is refused. */
  function safeDropText(raw) {
    if (typeof raw !== 'string') return null;
    const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (!lines.length || lines.some((l) => PATH_LIKE.some((re) => re.test(l.replace(/^["']/, ''))))) return null;
    const text = cleanText(lines.join(' '));
    if (!text) return null;
    return { kind: /^https?:\/\/\S+$/i.test(text) ? 'url' : 'text', text };
  }

  function minutesOfDay(value) {
    const m = /^(\d{1,2}):?(\d{2})/.exec(String(value || '').trim());
    if (!m) return null;
    const total = Number(m[1]) * 60 + Number(m[2]);
    return total >= 0 && total < 24 * 60 ? total : null;
  }

  /** The class starting within `lead` minutes, from the class timetable. `key` identifies one sitting. */
  function nextClass(courses, now = new Date(), lead = CLASS_LEAD_MIN) {
    const day = DAYS[now.getDay()];
    const nowMin = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
    let best = null;
    for (const c of Array.isArray(courses) ? courses : []) {
      for (const meeting of (c && c.meetings) || []) {
        if (!(meeting.days || []).includes(day)) continue;
        const begin = minutesOfDay(meeting.beginTime);
        if (begin === null) continue;
        const minutes = begin - nowMin;
        if (minutes <= 0 || minutes > lead || (best && best.minutes <= minutes)) continue;
        const code = noDashes(`${c.subject || ''}${c.courseNumber || ''}`).trim();
        best = {
          code,
          title: noDashes(c.title || code || 'Class'),
          location: noDashes(meeting.locationLabel || ''),
          minutes: Math.max(1, Math.ceil(minutes)),
          key: `${now.toDateString()}|${code}|${begin}`,
        };
      }
    }
    return best;
  }

  /** The Moodle course whose short or full name carries the timetable course code. */
  function matchCourse(courses, code) {
    const want = String(code || '').replace(/[^a-z0-9]/gi, '').toUpperCase();
    if (!want) return null;
    const flat = (s) => String(s || '').replace(/[^a-z0-9]/gi, '').toUpperCase();
    return (Array.isArray(courses) ? courses : []).find((c) => flat(c.shortname).includes(want) || flat(c.fullname).includes(want)) || null;
  }

  /** How many 20 minute eye breaks are due after this much continuous focus. */
  const eyeBreaksDue = (focusSec) => Math.floor(Math.max(0, Number(focusSec) || 0) / EYE_BREAK_SEC);

  /** Any whole number of minutes a custom timer may run for, or null. */
  const customMinutes = (value) => {
    const n = Number(value);
    return Number.isInteger(n) && n >= 1 && n <= MAX_COUNTDOWN_MIN ? n : null;
  };

  function startCountdown(minutes, now = Date.now()) {
    if (customMinutes(minutes) === null) return null;
    const totalSec = Number(minutes) * 60;
    return { totalSec, endTs: now + totalSec * 1000, minutes: Number(minutes) };
  }

  const countdownLeft = (c, now = Date.now()) => (c ? Math.max(0, Math.ceil((c.endTs - now) / 1000)) : 0);

  const api = {
    MAX_TEXT, COUNTDOWN_MINUTES, MAX_COUNTDOWN_MIN, customMinutes, EYE_BREAK_SEC, CLASS_LEAD_MIN, MAX_SPEECH_MS,
    cleanText, safeDropText, nextClass, matchCourse, eyeBreaksDue, startCountdown, countdownLeft,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.PolyKitKipReminders = api;
})(typeof window !== 'undefined' ? window : globalThis);

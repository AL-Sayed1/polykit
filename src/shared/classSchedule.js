// Class timetable shape shared by the main process (campus_data.json `schedule`) and the renderer
// (Today timetable, Calendar layer, notifier). UMD: renderer <script> + main-process require().
//
//   { term, termDescription, source, cachedAt,
//     courses: [{ id, subject, courseNumber, title, instructor, meetings: [
//       { days: ['SUN'…'SAT'], beginTime: 'HHMM', endTime: 'HHMM', room, building, locationLabel } ] }] }
//
// Every timetable is saved through normalizeClassSchedule(): the manual editor's and every addon's (api.schedule.set,
// api.campusData.update('schedule', …)). Fields outside this shape are dropped; an addon keeps its own extra data itself.
(function attachPolyKitClassSchedule(global) {
  'use strict';

  const DAY_CODES = Object.freeze(['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT']);
  const DAY_LABELS = Object.freeze({ SUN: 'Sun', MON: 'Mon', TUE: 'Tue', WED: 'Wed', THU: 'Thu', FRI: 'Fri', SAT: 'Sat' });
  const MAX_COURSES = 40;
  const MAX_MEETINGS = 14;

  const str = (v, max = 120) => String(v === undefined || v === null ? '' : v).trim().slice(0, max);

  /** "9:30", "09:30", "0930", "930" → "0930"; anything else → "". */
  function normalizeTime(v) {
    const raw = str(v, 8).replace(/\s+/g, '');
    const m = /^(\d{1,2}):?(\d{2})$/.exec(raw);
    if (!m) return '';
    const h = Number(m[1]);
    const min = Number(m[2]);
    if (h > 23 || min > 59) return '';
    return `${String(h).padStart(2, '0')}${String(min).padStart(2, '0')}`;
  }

  function normalizeDays(days) {
    const list = Array.isArray(days) ? days : String(days || '').split(/[\s,]+/);
    const out = [];
    for (const d of list) {
      const code = str(d, 9).slice(0, 3).toUpperCase();
      if (DAY_CODES.includes(code) && !out.includes(code)) out.push(code);
    }
    return out.sort((a, b) => DAY_CODES.indexOf(a) - DAY_CODES.indexOf(b));
  }

  function normalizeMeeting(m) {
    if (!m || typeof m !== 'object') return null;
    const days = normalizeDays(m.days);
    const beginTime = normalizeTime(m.beginTime ?? m.start);
    const endTime = normalizeTime(m.endTime ?? m.end);
    if (!days.length || !beginTime || !endTime || endTime <= beginTime) return null;
    const room = str(m.room, 40);
    const building = str(m.building, 60);
    return {
      days,
      beginTime,
      endTime,
      room,
      building,
      locationLabel: str(m.locationLabel, 80) || [building, room].filter(Boolean).join(' '),
    };
  }

  function normalizeCourse(c, i) {
    if (!c || typeof c !== 'object') return null;
    const subject = str(c.subject, 12).toUpperCase();
    const courseNumber = str(c.courseNumber, 12);
    const title = str(c.title, 120) || [subject, courseNumber].filter(Boolean).join(' ');
    if (!title) return null;
    const meetings = (Array.isArray(c.meetings) ? c.meetings : []).map(normalizeMeeting).filter(Boolean).slice(0, MAX_MEETINGS);
    const instructor = str(c.instructor, 80);
    return {
      id: str(c.id, 40) || `c${i + 1}`,
      subject,
      courseNumber,
      title,
      instructor,
      meetings,
    };
  }

  /** opts.source: 'manual' (the editor in Settings) or the id of the addon that supplied the timetable. */
  function normalizeClassSchedule(raw, { source = 'manual' } = {}) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const courses = (Array.isArray(src.courses) ? src.courses : []).map(normalizeCourse).filter(Boolean).slice(0, MAX_COURSES);
    return {
      term: str(src.term, 40),
      termDescription: str(src.termDescription, 80),
      source: str(source, 40) || 'manual',
      cachedAt: new Date().toISOString(),
      courses,
    };
  }

  /** Days shown on the week timetable: every day that is not a weekend day, from the first day of the week. */
  function weekDays(weekend = getWeekend()) {
    const off = normalizeDays(weekend);
    return orderedDays().filter((d) => !off.includes(d));
  }

  // Weekend days (renderer only; stored per device). The user picks them in Settings → Calendar → Class Timetable.
  // With no pick ("Automatic") they follow an addon's campus default, then the region the computer is set to.
  const WEEKEND_KEY = 'polykit_weekend_v1';
  const FALLBACK_WEEKEND = ['SAT', 'SUN'];
  let defaultWeekend = null;
  const store = () => {
    try {
      return global.localStorage || null;
    } catch (_) {
      return null;
    }
  };
  const validWeekend = (list) => list.length > 0 && list.length < 7;

  /** The region's weekend, from the computer's language and region settings (Saturday & Sunday if it gives none). */
  function regionWeekend(locale) {
    try {
      const tag = locale || global.navigator?.language || Intl.DateTimeFormat().resolvedOptions().locale;
      const loc = new Intl.Locale(tag);
      const info = typeof loc.getWeekInfo === 'function' ? loc.getWeekInfo() : loc.weekInfo;
      // weekInfo counts 1 = Monday … 7 = Sunday.
      const days = normalizeDays((info?.weekend || []).map((n) => DAY_CODES[Number(n) % 7]));
      return validWeekend(days) ? days : FALLBACK_WEEKEND.slice();
    } catch (_) {
      return FALLBACK_WEEKEND.slice();
    }
  }

  /** The stored pick, or [] when it is automatic. */
  function getWeekendChoice() {
    const raw = store()?.getItem(WEEKEND_KEY);
    const days = raw ? normalizeDays(raw) : [];
    return validWeekend(days) ? days : [];
  }

  /** The days "Automatic" means: the campus default, else the region's. */
  function automaticWeekend() {
    return defaultWeekend ? defaultWeekend.slice() : regionWeekend();
  }

  function getWeekend() {
    const pick = getWeekendChoice();
    return pick.length ? pick : automaticWeekend();
  }

  function hasWeekendChoice() {
    return getWeekendChoice().length > 0;
  }

  /** Saves the days; an empty or full-week list goes back to automatic. */
  function setWeekend(days) {
    const list = normalizeDays(days);
    if (!validWeekend(list)) store()?.removeItem(WEEKEND_KEY);
    else store()?.setItem(WEEKEND_KEY, list.join(','));
    return getWeekend();
  }

  /** A campus default for people who have not picked one; null goes back to the region's. */
  function setDefaultWeekend(days) {
    const list = normalizeDays(days || []);
    defaultWeekend = validWeekend(list) ? list : null;
    return getWeekend();
  }

  function isWeekendDay(date = new Date()) {
    return getWeekend().includes(DAY_CODES[date.getDay()]);
  }

  // First day of the week (renderer only; stored per device), picked in Settings → Calendar → Class Timetable.
  // With no pick it follows an addon's campus default, then the region the computer is set to.
  const WEEK_START_KEY = 'polykit_week_start_v1';
  const WEEK_STARTS = Object.freeze(['SUN', 'MON', 'SAT']);
  let defaultWeekStart = null;
  const asWeekStart = (day) => {
    const code = String(day || '').trim().toUpperCase().slice(0, 3);
    return WEEK_STARTS.includes(code) ? code : '';
  };

  /** The region's first day of the week, from the computer's language and region settings. */
  function regionWeekStart(locale) {
    try {
      const tag = locale || global.navigator?.language || Intl.DateTimeFormat().resolvedOptions().locale;
      const loc = new Intl.Locale(tag);
      const info = typeof loc.getWeekInfo === 'function' ? loc.getWeekInfo() : loc.weekInfo;
      return { 1: 'MON', 6: 'SAT', 7: 'SUN' }[info?.firstDay] || 'SUN';
    } catch (_) {
      return 'SUN';
    }
  }

  /** 'SUN' | 'MON' | 'SAT': the pick, else the campus default, else the region's. */
  function getWeekStart() {
    return asWeekStart(store()?.getItem(WEEK_START_KEY)) || automaticWeekStart();
  }

  /** The day "Automatic" means: the campus default, else the region's. */
  function automaticWeekStart() {
    return defaultWeekStart || regionWeekStart();
  }

  /** The stored pick, or '' when it is automatic. */
  function getWeekStartChoice() {
    return asWeekStart(store()?.getItem(WEEK_START_KEY));
  }

  /** Saves 'SUN', 'MON' or 'SAT'; anything else goes back to automatic. */
  function setWeekStart(day) {
    const code = asWeekStart(day);
    if (code) store()?.setItem(WEEK_START_KEY, code);
    else store()?.removeItem(WEEK_START_KEY);
    notifyWeekStart();
    return getWeekStart();
  }

  /** A campus default for people who have not picked one. */
  function setDefaultWeekStart(day) {
    defaultWeekStart = asWeekStart(day) || null;
    notifyWeekStart();
    return getWeekStart();
  }

  function notifyWeekStart() {
    try {
      global.dispatchEvent?.(new global.CustomEvent('polykit:weekstart', { detail: { weekStart: getWeekStart() } }));
    } catch (_) {
      /* no window here */
    }
  }

  /** The seven day codes, starting from the first day of the week. */
  function orderedDays(start = getWeekStart()) {
    const at = Math.max(0, DAY_CODES.indexOf(asWeekStart(start) || 'SUN'));
    return [...DAY_CODES.slice(at), ...DAY_CODES.slice(0, at)];
  }

  /** 0 (Sunday) … 6 (Saturday), like Date.getDay(), for the first day of the week. */
  function weekStartIndex(start = getWeekStart()) {
    return DAY_CODES.indexOf(asWeekStart(start) || 'SUN');
  }

  /** Midnight on the first day of the week that holds `date`. */
  function startOfWeek(date = new Date(), start = getWeekStart()) {
    const d = new Date(date);
    const back = (d.getDay() - weekStartIndex(start) + 7) % 7;
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() - back);
  }

  const api = {
    DAY_CODES,
    DAY_LABELS,
    normalizeTime,
    normalizeDays,
    normalizeMeeting,
    normalizeClassSchedule,
    weekDays,
    getWeekend,
    setWeekend,
    hasWeekendChoice,
    getWeekendChoice,
    automaticWeekend,
    regionWeekend,
    setDefaultWeekend,
    isWeekendDay,
    WEEK_STARTS,
    regionWeekStart,
    getWeekStart,
    getWeekStartChoice,
    automaticWeekStart,
    setWeekStart,
    setDefaultWeekStart,
    orderedDays,
    weekStartIndex,
    startOfWeek,
  };

  global.PolyKitClassSchedule = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);

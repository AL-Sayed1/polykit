// Class timetable shape shared by the main process (shared_data.json `schedule`) and the renderer
// (Today timetable, Calendar layer, notifier). UMD: renderer <script> + main-process require().
//
//   { term, termDescription, source, cachedAt,
//     termStart, termEnd: 'YYYY-MM-DD',
//     weeks: { count: 2-4, names: ['A', 'B'], start: 'YYYY-MM-DD' (the first day of a week 1) },
//     holidays: [{ from, to: 'YYYY-MM-DD', name, pausesWeeks }],
//     courses: [{ id, subject, courseNumber, title, instructor, meetings: [
//       { days: ['SUN'…'SAT'], beginTime: 'HHMM', endTime: 'HHMM', room, building, locationLabel, weeks: [1] } ] }] }
//
// The term dates, weeks, holidays and a meeting's weeks are left out when there are none: then a class meets every week.
// meetsOn() is the only place that decides whether a class takes place on a date.
//
// Every timetable is saved through normalizeClassSchedule(): the manual editor's and every addon's (api.schedule.set,
// api.sharedData.update('schedule', …)). Fields outside this shape are dropped; an addon keeps its own extra data itself.
(function attachPolyKitClassSchedule(global) {
  'use strict';

  const DAY_CODES = Object.freeze(['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT']);
  const DAY_LABELS = Object.freeze({ SUN: 'Sun', MON: 'Mon', TUE: 'Tue', WED: 'Wed', THU: 'Thu', FRI: 'Fri', SAT: 'Sat' });
  const MAX_COURSES = 40;
  const MAX_MEETINGS = 14;
  const MAX_WEEKS = 4;
  const MAX_HOLIDAYS = 60;
  const MAX_HOLIDAY_DAYS = 200;
  const PAUSED_WEEK_DAYS = 4; // a holiday that pauses the weeks has to cover this much of a week to skip it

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

  /** "2027-01-11" when it is a real date, else "". */
  function normalizeDate(v) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str(v, 40).slice(0, 10));
    if (!m) return '';
    const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
    return d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]) ? m[0] : '';
  }

  /** Days since 1970 of a calendar date ("2027-01-11" or a local Date). Never milliseconds: a clock change must not move a week. */
  function dayNumber(date) {
    const [y, m, d] = typeof date === 'string' ? date.split('-').map(Number) : [date.getFullYear(), date.getMonth() + 1, date.getDate()];
    return Date.UTC(y, m - 1, d) / 86400000;
  }

  function normalizeWeeks(raw) {
    const count = Math.min(MAX_WEEKS, Math.floor(Number(raw?.count) || 0));
    const start = normalizeDate(raw?.start);
    if (count < 2 || !start) return null;
    const names = Array.isArray(raw.names) ? raw.names : [];
    return { count, names: Array.from({ length: count }, (_, i) => str(names[i], 20) || 'ABCD'[i]), start };
  }

  function normalizeHoliday(h) {
    const from = normalizeDate(h?.from);
    const to = normalizeDate(h?.to) || from;
    if (!from || to < from || dayNumber(to) - dayNumber(from) >= MAX_HOLIDAY_DAYS) return null;
    return { from, to, name: str(h.name, 60) || 'Holiday', pausesWeeks: h.pausesWeeks === true };
  }

  /** weekCount: how many weeks the timetable repeats over; a class that meets in all of them carries no `weeks`. */
  function normalizeMeeting(m, weekCount = 1) {
    if (!m || typeof m !== 'object') return null;
    const days = normalizeDays(m.days);
    const beginTime = normalizeTime(m.beginTime ?? m.start);
    const endTime = normalizeTime(m.endTime ?? m.end);
    if (!days.length || !beginTime || !endTime || endTime <= beginTime) return null;
    const room = str(m.room, 40);
    const building = str(m.building, 60);
    const weeks = [...new Set((Array.isArray(m.weeks) ? m.weeks : []).map(Number))].filter((n) => Number.isInteger(n) && n >= 1 && n <= weekCount).sort();
    return {
      days,
      beginTime,
      endTime,
      room,
      building,
      locationLabel: str(m.locationLabel, 80) || [building, room].filter(Boolean).join(' '),
      ...(weeks.length && weeks.length < weekCount ? { weeks } : {}),
    };
  }

  function normalizeCourse(c, i, weekCount) {
    if (!c || typeof c !== 'object') return null;
    const subject = str(c.subject, 12).toUpperCase();
    const courseNumber = str(c.courseNumber, 12);
    const title = str(c.title, 120) || [subject, courseNumber].filter(Boolean).join(' ');
    if (!title) return null;
    const meetings = (Array.isArray(c.meetings) ? c.meetings : []).map((m) => normalizeMeeting(m, weekCount)).filter(Boolean).slice(0, MAX_MEETINGS);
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
    const weeks = normalizeWeeks(src.weeks);
    const termStart = normalizeDate(src.termStart);
    const lastDay = normalizeDate(src.termEnd);
    const termEnd = termStart && lastDay < termStart ? '' : lastDay;
    const holidays = (Array.isArray(src.holidays) ? src.holidays : []).map(normalizeHoliday).filter(Boolean)
      .sort((a, b) => a.from.localeCompare(b.from)).slice(0, MAX_HOLIDAYS);
    const courses = (Array.isArray(src.courses) ? src.courses : []).map((c, i) => normalizeCourse(c, i, weeks?.count || 1)).filter(Boolean).slice(0, MAX_COURSES);
    return {
      term: str(src.term, 40),
      termDescription: str(src.termDescription, 80),
      source: str(source, 40) || 'manual',
      cachedAt: new Date().toISOString(),
      ...(termStart ? { termStart } : {}),
      ...(termEnd ? { termEnd } : {}),
      ...(weeks ? { weeks } : {}),
      ...(holidays.length ? { holidays } : {}),
      courses,
    };
  }

  // ---- Which classes take place on a date ------------------------------------------------------------------------

  /** The holiday a date falls in, or null. */
  function holidayOn(schedule, date) {
    const day = dayNumber(date);
    return (schedule?.holidays || []).find((h) => dayNumber(h.from) <= day && day <= dayNumber(h.to)) || null;
  }

  /** 'before' or 'after' when a date is outside the term, else ''. */
  function outsideTerm(schedule, date) {
    const day = dayNumber(date);
    if (schedule?.termStart && day < dayNumber(schedule.termStart)) return 'before';
    if (schedule?.termEnd && day > dayNumber(schedule.termEnd)) return 'after';
    return '';
  }

  /** The weeks holidays cover, as numbers counted from a first day (0 is the week it starts). A day off here and there covers none. */
  function coveredWeeks(holidays, start) {
    const first = dayNumber(start);
    const off = new Set();
    for (const h of holidays || []) for (let day = dayNumber(h.from); day <= dayNumber(h.to); day++) off.add(day);
    const daysOff = new Map();
    for (const day of off) {
      const week = Math.floor((day - first) / 7);
      daysOff.set(week, (daysOff.get(week) || 0) + 1);
    }
    return [...daysOff].filter(([, days]) => days >= PAUSED_WEEK_DAYS).map(([week]) => week);
  }

  /** The number (1 to count) of the week a date is in, or 0 when every week is the same. Paused weeks are not counted. */
  function weekOf(schedule, date) {
    const weeks = schedule?.weeks;
    if (!weeks) return 0;
    const index = Math.floor((dayNumber(date) - dayNumber(weeks.start)) / 7);
    let counted = index;
    for (const i of coveredWeeks((schedule.holidays || []).filter((h) => h.pausesWeeks), weeks.start)) {
      if (i >= 0 && i < index) counted -= 1;
      else if (i < 0 && i >= index) counted += 1;
    }
    return (((counted % weeks.count) + weeks.count) % weeks.count) + 1;
  }

  /** "Week B" for the week a date is in, or the week's own name when it is a longer one, or '' when every week is the same. */
  function weekLabel(schedule, date) {
    const n = weekOf(schedule, date);
    if (!n) return '';
    const name = schedule.weeks.names[n - 1];
    return name.length <= 2 ? `Week ${name}` : name;
  }

  /** Whether a picture of a date's week shows a class time: like meetsOn, but a timetable can be looked at before its term. */
  function showsOn(schedule, meeting, date) {
    if (!(meeting?.days || []).includes(DAY_CODES[date.getDay()])) return false;
    if (meeting.weeks && schedule?.weeks && !meeting.weeks.includes(weekOf(schedule, date))) return false;
    return !holidayOn(schedule, date);
  }

  /** Whether a class time takes place on a date (a local Date): its day and week, inside the term and not on a holiday. */
  function meetsOn(schedule, meeting, date) {
    return showsOn(schedule, meeting, date) && !outsideTerm(schedule, date);
  }

  /**
   * A campus system rarely knows about holidays, or which weeks alternate. What the person set for a term stays when an
   * addon saves the same term's timetable again without it.
   */
  function keepTermSettings(previous, next) {
    if (!previous || !next || previous.term !== next.term) return next;
    const kept = {};
    for (const field of ['termStart', 'termEnd', 'weeks', 'holidays']) {
      if (next[field] === undefined && previous[field] !== undefined) kept[field] = previous[field];
    }
    return { ...kept, ...next };
  }

  /**
   * The next date a class takes place, today included, with every class time on it: { date, daysAhead, meetings: [{ course, meeting }] }.
   * accept({ course, meeting }, daysAhead) leaves out what does not count, such as a class that is over. Null when there is none.
   */
  function nextClassDay(schedule, from, accept = () => true) {
    const last = schedule?.weeks || schedule?.holidays || schedule?.termStart ? 366 : 7;
    for (let daysAhead = 0; daysAhead <= last; daysAhead++) {
      const date = new Date(from.getFullYear(), from.getMonth(), from.getDate() + daysAhead);
      if (outsideTerm(schedule, date) === 'after') return null;
      const meetings = [];
      for (const course of schedule?.courses || []) {
        for (const meeting of course.meetings || []) {
          if (meetsOn(schedule, meeting, date) && accept({ course, meeting }, daysAhead)) meetings.push({ course, meeting });
        }
      }
      if (meetings.length) return { date, daysAhead, meetings };
    }
    return null;
  }

  /** Days shown on the week timetable: every day that is not a weekend day, from the first day of the week. */
  function weekDays(weekend = getWeekend()) {
    const off = normalizeDays(weekend);
    return orderedDays().filter((d) => !off.includes(d));
  }

  // Weekend days (renderer only; stored per device). The user picks them in Settings → Calendar → Class Timetable.
  // With no pick ("Automatic") they follow the region the computer is set to.
  const WEEKEND_KEY = 'polykit_weekend_v1';
  const FALLBACK_WEEKEND = ['SAT', 'SUN'];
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

  /** The days "Automatic" means: the region's. */
  function automaticWeekend() {
    return regionWeekend();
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

  function isWeekendDay(date = new Date()) {
    return getWeekend().includes(DAY_CODES[date.getDay()]);
  }

  // First day of the week (renderer only; stored per device), picked in Settings → Calendar → Class Timetable.
  // With no pick it follows the region the computer is set to.
  const WEEK_START_KEY = 'polykit_week_start_v1';
  const WEEK_STARTS = Object.freeze(['SUN', 'MON', 'SAT']);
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

  /** 'SUN' | 'MON' | 'SAT': the pick, else the region's. */
  function getWeekStart() {
    return asWeekStart(store()?.getItem(WEEK_START_KEY)) || automaticWeekStart();
  }

  /** The day "Automatic" means: the region's. */
  function automaticWeekStart() {
    return regionWeekStart();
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
    normalizeDate,
    normalizeHoliday,
    normalizeClassSchedule,
    MAX_WEEKS,
    MAX_HOLIDAYS,
    MAX_HOLIDAY_DAYS,
    holidayOn,
    outsideTerm,
    coveredWeeks,
    weekOf,
    weekLabel,
    showsOn,
    meetsOn,
    keepTermSettings,
    nextClassDay,
    weekDays,
    getWeekend,
    setWeekend,
    hasWeekendChoice,
    getWeekendChoice,
    automaticWeekend,
    regionWeekend,
    isWeekendDay,
    WEEK_STARTS,
    regionWeekStart,
    getWeekStart,
    getWeekStartChoice,
    automaticWeekStart,
    setWeekStart,
    orderedDays,
    weekStartIndex,
    startOfWeek,
  };

  global.PolyKitClassSchedule = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);

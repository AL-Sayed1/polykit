// When a repeating task is due next. Pure, shared by the task store, the task form, Spotlight and the calendar export.
//
//   { every: 1-99, unit: 'day' | 'week' | 'month', days: ['MON'…] (weeks only), day: 1-31 (months only), until: 'YYYY-MM-DD' }
//
// Dates are calendar dates in the person's own time, never milliseconds, so a clock change moves nothing. A month too
// short for `day` uses its last day, and the next month goes back to the day that was asked for.
(function (root) {
  'use strict';

  const CS = root.PolyKitClassSchedule || require('./classSchedule');
  const MONDAY_FIRST = Object.freeze(['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN']);
  const WEEKDAYS = MONDAY_FIRST.slice(0, 5);
  const NAMES = Object.freeze({ MON: 'Monday', TUE: 'Tuesday', WED: 'Wednesday', THU: 'Thursday', FRI: 'Friday', SAT: 'Saturday', SUN: 'Sunday' });
  const MAX_EVERY = 99;

  const read = (ymd) => {
    const [y, m, d] = String(ymd).split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d));
  };
  const write = (date) => date.toISOString().slice(0, 10);
  const plus = (ymd, days) => {
    const d = read(ymd);
    d.setUTCDate(d.getUTCDate() + days);
    return write(d);
  };
  const dayOf = (ymd) => MONDAY_FIRST[(read(ymd).getUTCDay() + 6) % 7];

  /** The rule with every field checked, or null when it is none. `dueDate` fills in the weekday or day of the month. */
  function normalize(value, dueDate) {
    if (!value || typeof value !== 'object' || !['day', 'week', 'month'].includes(value.unit)) return null;
    const every = Math.round(Number(value.every ?? 1));
    if (!(every >= 1 && every <= MAX_EVERY)) return null;
    const due = CS.normalizeDate(dueDate);
    const out = { every, unit: value.unit };
    if (value.unit === 'week') {
      const days = CS.normalizeDays(value.days);
      if (!days.length && !due) return null;
      out.days = MONDAY_FIRST.filter((d) => (days.length ? days.includes(d) : d === dayOf(due)));
    }
    if (value.unit === 'month') {
      const day = Number(value.day);
      if (!(day >= 1 && day <= 31) && !due) return null;
      out.day = day >= 1 && day <= 31 ? Math.round(day) : Number(due.slice(8));
    }
    const until = CS.normalizeDate(value.until);
    if (until) out.until = until;
    return out;
  }

  /** The date after `dueDate`, or null when the task has ended. */
  function nextDue(dueDate, repeat) {
    const due = CS.normalizeDate(dueDate);
    const rule = normalize(repeat, due);
    if (!due || !rule) return null;
    let next;
    if (rule.unit === 'day') next = plus(due, rule.every);
    else if (rule.unit === 'week') {
      const today = MONDAY_FIRST.indexOf(dayOf(due));
      const later = rule.days.find((d) => MONDAY_FIRST.indexOf(d) > today);
      next = later
        ? plus(due, MONDAY_FIRST.indexOf(later) - today)
        : plus(due, rule.every * 7 - today + MONDAY_FIRST.indexOf(rule.days[0]));
    } else {
      const d = read(due);
      const year = d.getUTCFullYear();
      const month = d.getUTCMonth() + rule.every;
      const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
      next = write(new Date(Date.UTC(year, month, Math.min(rule.day, last))));
    }
    return rule.until && next > rule.until ? null : next;
  }

  /** The next date that is `today` or later: a task done late does not come back already overdue. */
  function nextFrom(dueDate, repeat, today) {
    let next = nextDue(dueDate, repeat);
    while (next && next < today) next = nextDue(next, repeat);
    return next;
  }

  const ordinal = (n) => `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`;

  /** "Every Monday and Wednesday", "Every 2 weeks on Friday", "Every month on the 5th". */
  function label(repeat) {
    const rule = normalize(repeat);
    if (!rule) return '';
    const { every, unit, days } = rule;
    if (unit === 'day') return every === 1 ? 'Every day' : `Every ${every} days`;
    if (unit === 'month') return `${every === 1 ? 'Every month' : `Every ${every} months`} on the ${ordinal(rule.day)}`;
    const names = days.map((d) => NAMES[d]);
    const said = days.join() === WEEKDAYS.join() ? 'weekday' : names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0];
    if (every === 1) return days.length === 7 ? 'Every day' : `Every ${said}`;
    return `Every ${every} weeks on ${said === 'weekday' ? 'weekdays' : said}`;
  }

  /** The same rule for a calendar file (RFC 5545). The event's own times must be local, or the weekday could be another one. */
  function rrule(repeat) {
    const rule = normalize(repeat);
    if (!rule) return '';
    const parts = [`FREQ=${{ day: 'DAILY', week: 'WEEKLY', month: 'MONTHLY' }[rule.unit]}`];
    if (rule.every > 1) parts.push(`INTERVAL=${rule.every}`);
    if (rule.unit === 'week') parts.push(`BYDAY=${rule.days.map((d) => d.slice(0, 2)).join(',')}`);
    if (rule.unit === 'month') {
      // A calendar skips a month without the 31st. The last of 28, 29, 30 and 31 is the day meant here.
      if (rule.day > 28) parts.push(`BYMONTHDAY=${[28, 29, 30, 31].filter((d) => d <= rule.day).join(',')}`, 'BYSETPOS=-1');
      else parts.push(`BYMONTHDAY=${rule.day}`);
    }
    if (rule.until) parts.push(`UNTIL=${rule.until.replace(/-/g, '')}T235959`);
    return parts.join(';');
  }

  const api = Object.freeze({ MONDAY_FIRST, normalize, nextDue, nextFrom, label, rrule, dayOf });
  root.PolyKitRepeat = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

// The repeat words of a task typed in Spotlight or said to Kip: "every monday", "every 2 weeks on friday", "… daily".
// Used by spotlightParser.js; src/shared/repeat.js decides what a rule means.
(function attachPolyKitSpotlightRepeat(root) {
  'use strict';

  const pad2 = (n) => String(n).padStart(2, '0');
  const localDate = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  const DAY_CODES = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

  /** The repeat words in a task ({ repeat, rest }), or null. "Daily standup" is a name: "daily" counts only after the title. */
  function extract(text) {
    const day = '(?:sun|mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?)(?:day)?s?';
    const days = `${day}(?:(?:\\s*,\\s*(?:and\\s+)?|\\s+and\\s+|\\s*&\\s*)${day})*`;
    const end = '(?=\\s|$|[.,!?;:])';
    const codes = (words) => [...new Set((words.match(new RegExp(`\\b${day}\\b`, 'gi')) || []).map((w) => w.slice(0, 3).toUpperCase()))];
    const found = (m, repeat) => ({ repeat, rest: text.replace(m[0], ' ') });
    let m = new RegExp(`\\s(?:on\\s+)?every\\s+(${days})${end}`, 'i').exec(text);
    if (m) return found(m, { every: 1, unit: 'week', days: codes(m[1]) });
    m = new RegExp(`\\severy\\s+weekday${end}`, 'i').exec(text);
    if (m) return found(m, { every: 1, unit: 'week', days: DAY_CODES.slice(1, 6) });
    m = new RegExp(`\\severy\\s+(?:(\\d{1,2}|other)\\s+)?(day|week|month)s?(?:\\s+on\\s+(?:(${days})|(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?))?${end}`, 'i').exec(text);
    if (m) {
      const every = !m[1] ? 1 : m[1].toLowerCase() === 'other' ? 2 : Number(m[1]);
      const unit = m[2].toLowerCase();
      const monthDay = Number(m[4]);
      const fits = every >= 1 && (!m[3] || unit === 'week') && (!m[4] || (unit === 'month' && monthDay >= 1 && monthDay <= 31));
      if (fits) return found(m, { every, unit, ...(m[3] ? { days: codes(m[3]) } : {}), ...(m[4] ? { day: monthDay } : {}) });
    }
    m = new RegExp(`\\S\\s+daily${end}`, 'i').exec(text);
    return m ? { repeat: { every: 1, unit: 'day' }, rest: text.replace(m[0], `${m[0][0]} `) } : null;
  }

  /** The first date of a repeating task that names none: today, unless today is another day or its time has passed. */
  function firstDay(repeat, dueTime, now) {
    const passed = dueTime && dueTime <= `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
    for (let ahead = passed ? 1 : 0; ahead < 70; ahead++) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + ahead);
      if (repeat.days && !repeat.days.includes(DAY_CODES[d.getDay()])) continue;
      if (repeat.day && d.getDate() !== repeat.day) continue;
      return localDate(d);
    }
    return localDate(now);
  }

  root.PolyKitSpotlightRepeat = { extract, firstDay };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.PolyKitSpotlightRepeat;
})(typeof window !== 'undefined' ? window : globalThis);

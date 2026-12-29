// When a typed task is for: the time, the repeat and the date in "essay friday 5pm", "اختبار الخميس" or "quiz every monday".
// What is understood is taken out of the words; everything else stays. Used by spotlightParser.js. Pure (UMD).
(function attachPolyKitTaskWhen(root) {
  'use strict';

  const node = typeof module !== 'undefined' && module.exports;
  const Repeating = root.PolyKitSpotlightRepeat || (node ? require('./spotlightRepeat') : null);

  function formatIsoDateLocal(d) {
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function mondayOfIsoWeek(d) {
    const isoDow = (d.getDay() + 6) % 7; // Monday = 0 .. Sunday = 6
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() - isoDow);
  }

  function nthWeekdayOfMonth(year, month, targetDow, ordinal) {
    if (ordinal === 'last') {
      const lastDay = new Date(year, month + 1, 0);
      const diff = (lastDay.getDay() - targetDow + 7) % 7;
      return new Date(year, month, lastDay.getDate() - diff);
    }
    const ordMap = { first: 1, '1st': 1, second: 2, '2nd': 2, third: 3, '3rd': 3, fourth: 4, '4th': 4, fifth: 5, '5th': 5 };
    const nth = ordMap[ordinal] || 1;
    const firstDay = new Date(year, month, 1);
    const offset = (targetDow - firstDay.getDay() + 7) % 7;
    const dayNum = 1 + offset + (nth - 1) * 7;
    const candidate = new Date(year, month, dayNum);
    if (candidate.getMonth() !== month) return null;
    return candidate;
  }

  function addMonthsClamped(baseDate, monthsToAdd) {
    const targetMonthIdx = baseDate.getMonth() + monthsToAdd;
    const targetYear = baseDate.getFullYear() + Math.floor(targetMonthIdx / 12);
    const normMonth = ((targetMonthIdx % 12) + 12) % 12;
    const maxDay = new Date(targetYear, normMonth + 1, 0).getDate();
    return new Date(targetYear, normMonth, Math.min(baseDate.getDate(), maxDay));
  }

  const WEEKDAY_MAP = {
    sunday: 0, sun: 0,
    monday: 1, mon: 1,
    tuesday: 2, tue: 2, tues: 2,
    wednesday: 3, wed: 3,
    thursday: 4, thu: 4, thur: 4, thurs: 4,
    friday: 5, fri: 5,
    saturday: 6, sat: 6,
  };

  const MONTH_MAP = {
    jan: 0, january: 0,
    feb: 1, february: 1,
    mar: 2, march: 2,
    apr: 3, april: 3,
    may: 4,
    jun: 5, june: 5,
    jul: 6, july: 6,
    aug: 7, august: 7,
    sep: 8, sept: 8, september: 8,
    oct: 9, october: 9,
    nov: 10, november: 10,
    dec: 11, december: 11,
  };

  // =========================================================================
  // ARABIC DAYS AND TIMES, AS THE ENGLISH WORDS THE REST READS
  // =========================================================================
  const EDGE = ['(?<![\\p{L}\\p{N}])', '(?![\\p{L}\\p{N}])'];
  const NEXT = '(?:\\s+(?:القادم|القادمة|الجاي|الجاية|المقبل|المقبلة))?';
  const THE = '(?:(?:ل|ب)?(?:يوم\\s+)?ال|لل)';
  const AR_WORDS = [
    ['(?:ال)?(?:اسبوع|أسبوع)\\s+(?:القادم|الجاي|المقبل)', 'next week'],
    ['(?:ال)?شهر\\s+(?:القادم|الجاي|المقبل)', 'next month'],
    ['بعد\\s+(?:غد|غدا|غداً|بكرة|بكره|باجر)|عقب\\s+(?:باجر|بكرة|بكره)', 'day after tomorrow'],
    ['غدا|غداً|غدًا|بكرة|بكره|باجر', 'tomorrow'],
    ['اليوم', 'today'],
    ['الليلة|الليله', 'tonight'],
    [`${THE}(?:أحد|احد)${NEXT}`, 'sunday'],
    [`${THE}(?:اثنين|إثنين|أثنين)${NEXT}`, 'monday'],
    [`${THE}ثلاثا(?:ء)?${NEXT}`, 'tuesday'],
    [`${THE}(?:أربعاء|اربعاء|أربعا|اربعا)${NEXT}`, 'wednesday'],
    [`${THE}خميس${NEXT}`, 'thursday'],
    [`${THE}جمع[ةه]${NEXT}`, 'friday'],
    [`${THE}سبت${NEXT}`, 'saturday'],
  ].map(([words, to]) => [new RegExp(`${EDGE[0]}(?:${words})${EDGE[1]}`, 'gu'), to]);
  const AR_MONTHS = { يناير: 'january', فبراير: 'february', مارس: 'march', ابريل: 'april', أبريل: 'april', مايو: 'may', يونيو: 'june', يونيه: 'june', يوليو: 'july', يوليه: 'july', اغسطس: 'august', أغسطس: 'august', سبتمبر: 'september', اكتوبر: 'october', أكتوبر: 'october', نوفمبر: 'november', ديسمبر: 'december' };
  const AR_MONTH_RE = new RegExp(`${EDGE[0]}(\\d{1,2})\\s+(${Object.keys(AR_MONTHS).join('|')})${EDGE[1]}`, 'gu');
  const AR_HALF = 'صباحا|صباحاً|صباحًا|الصبح|مساء|مساءً|العصر|الظهر|المغرب|العشاء|بالليل|الليل';
  const AR_TIME_RE = new RegExp(`${EDGE[0]}(?:(?:ال)?ساع[ةه]\\s+(\\d{1,2})(?::(\\d{2}))?(?:\\s+(${AR_HALF}))?|(\\d{1,2})(?::(\\d{2}))?\\s+(${AR_HALF}))${EDGE[1]}`, 'gu');

  /** { text, restore(title) }: restore puts back every Arabic word that was not used after all. */
  function fromArabic(text) {
    if (!/[\u0600-\u06FF]/.test(text)) return { text, restore: (title) => title };
    const swapped = [];
    const swap = (from, to) => {
      swapped.push([to, from]);
      return to;
    };
    let out = text.replace(/[٠-٩]+/g, (m) => swap(m, [...m].map((c) => c.charCodeAt(0) - 0x660).join('')));
    out = out.replace(AR_TIME_RE, (m, h1, m1, half1, h2, m2, half2) => {
      const hour = Number(h1 || h2);
      const half = half1 || half2 || '';
      if (hour < 1 || hour > 12) return m;
      const pm = half ? !/^(?:صباح|الصبح)/.test(half) : isAfternoon(hour);
      return swap(m, `${hour}:${m1 || m2 || '00'}${pm ? 'pm' : 'am'}`);
    });
    out = out.replace(AR_MONTH_RE, (m, day, month) => swap(m, `${day} ${AR_MONTHS[month]}`));
    for (const [re, to] of AR_WORDS) out = out.replace(re, (m) => swap(m, to));
    const restore = (title) => {
      let back = title;
      for (const [to, from] of [...swapped].reverse()) back = back.replace(new RegExp(`(?<![\\p{L}\\p{N}])${to}(?![\\p{L}\\p{N}])`, 'iu'), from);
      return back.replace(/\s+(?:في|قبل|يوم|بتاريخ)$/u, '').trim();
    };
    return { text: out, restore };
  }

  // =========================================================================
  // "MONDAY 9", "AT 4": AN HOUR WITHOUT AM OR PM
  // =========================================================================
  /** Students mean 1 to 7 in the afternoon and 8 to 12 in the morning, up to noon. */
  const isAfternoon = (hour) => hour <= 7 || hour === 12;
  const DAY_WORD = `(?:${Object.keys(WEEKDAY_MAP).join('|')}|today|tomorrow|tmrw?|tonight)`;
  // Only where nothing it could count follows: "monday 9 questions" and "at 5 different places" are not times.
  const AFTER = `(?=\\s*(?:$|[,;.!?)](?:\\s|$)|!)|\\s+(?:${DAY_WORD}|on|in|for|with|room|next|this|by|[a-z]{2,5}\\s?-?\\d{4}[a-z]?)(?:\\s|$))`;
  const BARE = [new RegExp(`(\\s${DAY_WORD})(?:\\s+at)?\\s+(\\d{1,2})${AFTER}`, 'i'), new RegExp(`(\\s)at\\s+(\\d{1,2})${AFTER}`, 'i')];

  // "monday 9-11": it starts at 9, and the hours stay in the title.
  const RANGE = new RegExp(`\\s${DAY_WORD}(?:\\s+(?:at|from))?\\s+(\\d{1,2})\\s*(?:-|–|to|till|until)\\s*(\\d{1,2})${AFTER}`, 'i');
  const clock = (hour) => `${pad2(isAfternoon(hour) && hour < 12 ? hour + 12 : hour)}:00`;

  function bareTime(working) {
    const range = RANGE.exec(working);
    if (range && range[1] >= 1 && range[1] <= 12 && range[2] <= 12) return { dueTime: clock(Number(range[1])), working };
    for (const re of BARE) {
      const m = re.exec(working);
      const hour = m && Number(m[2]);
      if (!m || hour < 1 || hour > 12) continue;
      return { dueTime: clock(hour), working: working.replace(m[0], `${m[1]} `) };
    }
    return null;
  }

  // =========================================================================
  // THE TIME, THE REPEAT AND THE DATE
  // =========================================================================
  /** read(' words ', now) → { working, dueDate, dueTime, repeat }: `working` is what is left of the words. */
  function read(words, refNow) {
    let working = words;

    // 2. Time extraction (does NOT match bare numbers like "Lab 5")
    let dueTime = '';
    const ampmRe = /(?:^|\s)(?:at\s+)?(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)(?=\s|$|[.,!?;:])/i;
    const mAmPm = working.match(ampmRe);
    if (mAmPm) {
      let hr = Number(mAmPm[1]);
      const min = Number(mAmPm[2] || 0);
      const meridiem = mAmPm[3].toLowerCase();
      if (hr >= 1 && hr <= 12 && min >= 0 && min <= 59) {
        if (meridiem === 'pm' && hr < 12) hr += 12;
        if (meridiem === 'am' && hr === 12) hr = 0;
        dueTime = `${pad2(hr)}:${pad2(min)}`;
        working = working.replace(mAmPm[0], ' ');
      }
    }

    if (!dueTime) {
      const h24Re = /(?:^|\s)(?:at\s+)?([01]?\d|2[0-3]):([0-5]\d)(?=\s|$|[.,!?;:])/;
      const m24 = working.match(h24Re);
      if (m24) {
        dueTime = `${pad2(Number(m24[1]))}:${pad2(Number(m24[2]))}`;
        working = working.replace(m24[0], ' ');
      }
    }

    if (!dueTime) {
      const oclockRe = /(?:^|\s)(?:at\s+)?(\d{1,2})\s+o'?clock(?=\s|$|[.,!?;:])/i;
      const mOclock = working.match(oclockRe);
      if (mOclock) {
        const hr = Number(mOclock[1]);
        if (hr >= 1 && hr <= 12) {
          dueTime = `${pad2(hr)}:00`;
          working = working.replace(mOclock[0], ' ');
        }
      }
    }

    if (!dueTime) {
      const bare = bareTime(working);
      if (bare) ({ dueTime, working } = bare);
    }

    let impliedTodayFromTonight = false;
    if (!dueTime) {
      const namedTimeRe = /(?:^|\s)(?:at\s+)?(noon|midnight|eod|end of day|morning|afternoon|evening|tonight)(?=\s|$|[.,!?;:])/i;
      const mNamed = working.match(namedTimeRe);
      if (mNamed) {
        const word = mNamed[1].toLowerCase();
        if (word === 'noon') dueTime = '12:00';
        else if (word === 'midnight') dueTime = '23:59';
        else if (word === 'eod' || word === 'end of day') dueTime = '17:00';
        else if (word === 'morning') dueTime = '09:00';
        else if (word === 'afternoon') dueTime = '14:00';
        else if (word === 'evening') dueTime = '19:00';
        else if (word === 'tonight') {
          dueTime = '21:00';
          impliedTodayFromTonight = true;
        }
        working = working.replace(mNamed[0], ' ');
      }
    }

    const baseDate = new Date(refNow.getFullYear(), refNow.getMonth(), refNow.getDate());

    // 2b. "every monday", "every 2 weeks", "daily": taken out first, so its weekday is not read as a single date.
    const repeating = Repeating.extract(working);
    const repeat = repeating?.repeat || null;
    if (repeating) {
      working = repeating.rest;
      const until = /\s(?:until|till)\s+(.+)$/i.exec(working);
      const end = until && read(` ${until[1]} `, refNow);
      if (end?.dueDate) {
        repeat.until = end.dueDate;
        working = `${working.slice(0, until.index)} ${end.working.trim()} `;
      }
    }

    // 3. Date extraction (most specific composite phrases FIRST)
    let dueDate = '';
    const WDAY = '(?:monday|mon|tuesday|tue|tues|wednesday|wed|thursday|thu|thur|thurs|friday|fri|saturday|sat|sunday|sun)';
    const MON = '(?:jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|sept|september|oct|october|nov|november|dec|december)';
    const PREP = '(?:(?:on|by|due|before)\\s+)?';

    // 3A. Ordinal weekday in month: "first sunday next month", "last friday of this month", "2nd monday of jan"
    const ordWeekdayMonthRe = new RegExp(
      `(?:^|\\s)${PREP}(?:the\\s+)?(first|1st|second|2nd|third|3rd|fourth|4th|fifth|5th|last)\\s+(${WDAY})\\s+(?:(?:of|in)\\s+)?(this\\s+month|next\\s+month|${MON})(?:,?\\s*(\\d{4}))?(?=\\s|$|[.,!?;:])`,
      'i'
    );
    // 3B. Month boundary: "end of next month", "first day of next month", "end of month", "eom", "last day of dec"
    const monthBoundRe = new RegExp(
      `(?:^|\\s)${PREP}(?:the\\s+)?(first|start|beginning|end|last)\\s+(?:day\\s+)?(?:of\\s+)?(?:the\\s+)?(this\\s+month|next\\s+month|month|${MON})(?:,?\\s*(\\d{4}))?(?=\\s|$|[.,!?;:])`,
      'i'
    );
    const eomRe = new RegExp(`(?:^|\\s)${PREP}(?:eom|end of month)(?=\\s|$|[.,!?;:])`, 'i');
    // 3C. Weekday + week modifier: "sunday next week", "next week sunday", "friday of this week", "monday in 2 weeks"
    const wdNextWeekRe = new RegExp(
      `(?:^|\\s)${PREP}(${WDAY})\\s+(?:of\\s+)?next\\s+week(?=\\s|$|[.,!?;:])`,
      'i'
    );
    const nextWeekWdRe = new RegExp(
      `(?:^|\\s)${PREP}next\\s+week(?:'s)?\\s+(${WDAY})(?=\\s|$|[.,!?;:])`,
      'i'
    );
    const wdThisWeekRe = new RegExp(
      `(?:^|\\s)${PREP}(${WDAY})\\s+(?:of\\s+)?this\\s+week(?=\\s|$|[.,!?;:])`,
      'i'
    );
    const thisWeekWdRe = new RegExp(
      `(?:^|\\s)${PREP}this\\s+week(?:'s)?\\s+(${WDAY})(?=\\s|$|[.,!?;:])`,
      'i'
    );
    const wdInWeeksRe = new RegExp(
      `(?:^|\\s)${PREP}(${WDAY})\\s+in\\s+(\\d{1,2})\\s+weeks?(?=\\s|$|[.,!?;:])`,
      'i'
    );
    // 3D. Explicit dates
    const isoDateRe = new RegExp(`(?:^|\\s)${PREP}(\\d{4})-(\\d{1,2})-(\\d{1,2})(?=\\s|$|[.,!?;:])`, 'i');
    const monthFirstRe = new RegExp(
      `(?:^|\\s)${PREP}(${MON})\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s*(\\d{4}))?(?=\\s|$|[.,!?;:])`,
      'i'
    );
    const dayFirstRe = new RegExp(
      `(?:^|\\s)${PREP}(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${MON})(?:,?\\s*(\\d{4}))?(?=\\s|$|[.,!?;:])`,
      'i'
    );
    const slashDateRe = new RegExp(
      `(?:^|\\s)${PREP}(?:(part|step|score|grade|page|slide|chapter|q|quiz|lab|task)\\s+)?(\\d{1,2})\\/(\\d{1,2})(?:\\/(\\d{2,4}))?(?=\\s|$|[.,!?;:])`,
      'i'
    );
    // 3E. Multi-word relative dates
    const dayAfterRe = new RegExp(`(?:^|\\s)${PREP}(?:the\\s+)?day after tomorrow(?=\\s|$|[.,!?;:])`, 'i');
    const weekFromRe = new RegExp(
      `(?:^|\\s)${PREP}(?:a|1)\\s+week\\s+from\\s+(today|tomorrow|tmr|tmrw|${WDAY})(?=\\s|$|[.,!?;:])`,
      'i'
    );
    const inRelRe = new RegExp(
      `(?:^|\\s)${PREP}in\\s+(\\d{1,3})\\s*(days?|weeks?|wks?|months?|mos?)(?=\\s|$|[.,!?;:])`,
      'i'
    );
    const relFromNowRe = new RegExp(
      `(?:^|\\s)${PREP}(\\d{1,3})\\s*(days?|weeks?|wks?|months?|mos?)\\s+(?:from\\s+(?:now|today))(?=\\s|$|[.,!?;:])`,
      'i'
    );
    const plusRelRe = /(?:^|\s)\+(\d{1,3})([dwm])(?=\s|$|[.,!?;:])/i;
    const weekendRe = new RegExp(`(?:^|\\s)${PREP}(?:(this|next)\\s+)?weekend(?=\\s|$|[.,!?;:])`, 'i');
    const eowRe = new RegExp(`(?:^|\\s)${PREP}(?:eow|end of (?:the )?week)(?=\\s|$|[.,!?;:])`, 'i');
    const nextWeekRe = new RegExp(`(?:^|\\s)${PREP}next\\s+week(?=\\s|$|[.,!?;:])`, 'i');
    const nextMonthRe = new RegExp(`(?:^|\\s)${PREP}next\\s+month(?=\\s|$|[.,!?;:])`, 'i');
    // 3F. Simple relative words & bare/this/next weekday
    const relWordRe = new RegExp(`(?:^|\\s)${PREP}(today|tomorrow|tmr|tmrw)(?=\\s|$|[.,!?;:])`, 'i');
    const weekdayRe = new RegExp(`(?:^|\\s)${PREP}(?:(this|next)\\s+)?(${WDAY})(?=\\s|$|[.,!?;:])`, 'i');

    const resolveTargetMonthYear = (spec, explicitYr) => {
      const s = String(spec || '').toLowerCase().trim();
      if (s === 'this month' || s === 'month') {
        return { year: baseDate.getFullYear(), month: baseDate.getMonth() };
      }
      if (s === 'next month') {
        const nm = new Date(baseDate.getFullYear(), baseDate.getMonth() + 1, 1);
        return { year: nm.getFullYear(), month: nm.getMonth() };
      }
      const mIdx = MONTH_MAP[s];
      if (mIdx === undefined) return null;
      let yr = explicitYr ? Number(explicitYr) : baseDate.getFullYear();
      if (!explicitYr && mIdx < baseDate.getMonth()) yr += 1;
      return { year: yr, month: mIdx };
    };

    if (ordWeekdayMonthRe.test(working)) {
      const m = working.match(ordWeekdayMonthRe);
      const ord = m[1].toLowerCase();
      const targetDow = WEEKDAY_MAP[m[2].toLowerCase()];
      const ym = resolveTargetMonthYear(m[3], m[4]);
      if (ym && targetDow !== undefined) {
        const d = nthWeekdayOfMonth(ym.year, ym.month, targetDow, ord);
        if (d) {
          dueDate = formatIsoDateLocal(d);
          working = working.replace(m[0], ' ');
        }
      }
    } else if (monthBoundRe.test(working)) {
      const m = working.match(monthBoundRe);
      const posWord = m[1].toLowerCase();
      const ym = resolveTargetMonthYear(m[2], m[3]);
      if (ym) {
        const d =
          posWord === 'end' || posWord === 'last'
            ? new Date(ym.year, ym.month + 1, 0)
            : new Date(ym.year, ym.month, 1);
        dueDate = formatIsoDateLocal(d);
        working = working.replace(m[0], ' ');
      }
    } else if (eomRe.test(working)) {
      const m = working.match(eomRe);
      const d = new Date(baseDate.getFullYear(), baseDate.getMonth() + 1, 0);
      dueDate = formatIsoDateLocal(d);
      working = working.replace(m[0], ' ');
    } else if (wdNextWeekRe.test(working) || nextWeekWdRe.test(working)) {
      const m = working.match(wdNextWeekRe) || working.match(nextWeekWdRe);
      const targetDow = WEEKDAY_MAP[m[1].toLowerCase()];
      if (targetDow !== undefined) {
        const mon = mondayOfIsoWeek(baseDate);
        const isoTarget = (targetDow + 6) % 7;
        const d = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 7 + isoTarget);
        dueDate = formatIsoDateLocal(d);
        working = working.replace(m[0], ' ');
      }
    } else if (wdThisWeekRe.test(working) || thisWeekWdRe.test(working)) {
      const m = working.match(wdThisWeekRe) || working.match(thisWeekWdRe);
      const targetDow = WEEKDAY_MAP[m[1].toLowerCase()];
      if (targetDow !== undefined) {
        const mon = mondayOfIsoWeek(baseDate);
        const isoTarget = (targetDow + 6) % 7;
        let d = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + isoTarget);
        if (d < baseDate) d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7);
        dueDate = formatIsoDateLocal(d);
        working = working.replace(m[0], ' ');
      }
    } else if (wdInWeeksRe.test(working)) {
      const m = working.match(wdInWeeksRe);
      const targetDow = WEEKDAY_MAP[m[1].toLowerCase()];
      const wks = Number(m[2]);
      if (targetDow !== undefined) {
        const mon = mondayOfIsoWeek(baseDate);
        const isoTarget = (targetDow + 6) % 7;
        const d = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + wks * 7 + isoTarget);
        dueDate = formatIsoDateLocal(d);
        working = working.replace(m[0], ' ');
      }
    } else if (isoDateRe.test(working)) {
      const m = working.match(isoDateRe);
      const yr = Number(m[1]);
      const mon = Number(m[2]);
      const day = Number(m[3]);
      const d = new Date(yr, mon - 1, day);
      if (d.getFullYear() === yr && d.getMonth() === mon - 1 && d.getDate() === day) {
        dueDate = formatIsoDateLocal(d);
        working = working.replace(m[0], ' ');
      }
    } else if (monthFirstRe.test(working)) {
      const m = working.match(monthFirstRe);
      const mon = MONTH_MAP[m[1].toLowerCase()];
      const day = Number(m[2]);
      let yr = m[3] ? Number(m[3]) : baseDate.getFullYear();
      if (mon !== undefined && day >= 1 && day <= 31) {
        let d = new Date(yr, mon, day);
        if (d.getMonth() === mon) {
          if (!m[3] && d < baseDate) d = new Date(yr + 1, mon, day);
          dueDate = formatIsoDateLocal(d);
          working = working.replace(m[0], ' ');
        }
      }
    } else if (dayFirstRe.test(working)) {
      const m = working.match(dayFirstRe);
      const day = Number(m[1]);
      const mon = MONTH_MAP[m[2].toLowerCase()];
      let yr = m[3] ? Number(m[3]) : baseDate.getFullYear();
      if (mon !== undefined && day >= 1 && day <= 31) {
        let d = new Date(yr, mon, day);
        if (d.getMonth() === mon) {
          if (!m[3] && d < baseDate) d = new Date(yr + 1, mon, day);
          dueDate = formatIsoDateLocal(d);
          working = working.replace(m[0], ' ');
        }
      }
    } else if (slashDateRe.test(working)) {
      const m = working.match(slashDateRe);
      if (!m[1]) {
        const day = Number(m[2]);
        const mon = Number(m[3]);
        let yr = m[4] ? Number(m[4]) : baseDate.getFullYear();
        if (yr < 100) yr += 2000;
        if (mon >= 1 && mon <= 12 && day >= 1 && day <= 31) {
          let d = new Date(yr, mon - 1, day);
          if (d.getMonth() === mon - 1 && d.getDate() === day) {
            if (!m[4] && d < baseDate) d = new Date(yr + 1, mon - 1, day);
            dueDate = formatIsoDateLocal(d);
            working = working.replace(m[0], ' ');
          }
        }
      }
    }

    // "Sunday 18 May" says one day twice.
    if (dueDate) {
      const said = new RegExp(`(?:^|\\s)${PREP}(${WDAY})(?=\\s|$|[.,!?;:])`, 'i').exec(working);
      if (said && WEEKDAY_MAP[said[1].toLowerCase()] === new Date(`${dueDate}T12:00:00`).getDay()) working = working.replace(said[0], ' ');
    }

    if (!dueDate) {
      if (dayAfterRe.test(working)) {
        const m = working.match(dayAfterRe);
        const d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + 2);
        dueDate = formatIsoDateLocal(d);
        working = working.replace(m[0], ' ');
      } else if (weekFromRe.test(working)) {
        const m = working.match(weekFromRe);
        const anchor = m[1].toLowerCase();
        let d;
        if (anchor === 'today') {
          d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + 7);
        } else if (anchor === 'tomorrow' || anchor === 'tmr' || anchor === 'tmrw') {
          d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + 8);
        } else {
          const targetDow = WEEKDAY_MAP[anchor];
          let delta = (targetDow - baseDate.getDay() + 7) % 7;
          if (delta === 0) delta = 7;
          d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + delta + 7);
        }
        dueDate = formatIsoDateLocal(d);
        working = working.replace(m[0], ' ');
      } else if (inRelRe.test(working) || relFromNowRe.test(working)) {
        const m = working.match(inRelRe) || working.match(relFromNowRe);
        const n = Number(m[1]);
        const unit = m[2].toLowerCase();
        const d = unit.startsWith('m')
          ? addMonthsClamped(baseDate, n)
          : new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + n * (unit.startsWith('w') ? 7 : 1));
        dueDate = formatIsoDateLocal(d);
        working = working.replace(m[0], ' ');
      } else if (plusRelRe.test(working)) {
        const m = working.match(plusRelRe);
        const n = Number(m[1]);
        const u = m[2].toLowerCase();
        const d =
          u === 'm'
            ? addMonthsClamped(baseDate, n)
            : new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + n * (u === 'w' ? 7 : 1));
        dueDate = formatIsoDateLocal(d);
        working = working.replace(m[0], ' ');
      } else if (weekendRe.test(working)) {
        const m = working.match(weekendRe);
        const modWord = String(m[1] || '').toLowerCase();
        const mon = mondayOfIsoWeek(baseDate);
        const offsetDays = modWord === 'next' ? 12 : 5; // Saturday of this/next ISO week
        let d = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + offsetDays);
        if (!modWord && d < baseDate) d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7);
        dueDate = formatIsoDateLocal(d);
        working = working.replace(m[0], ' ');
      } else if (eowRe.test(working)) {
        const m = working.match(eowRe);
        const mon = mondayOfIsoWeek(baseDate);
        let d = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 6); // Sunday of current week
        if (d < baseDate) d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7);
        dueDate = formatIsoDateLocal(d);
        working = working.replace(m[0], ' ');
      } else if (nextWeekRe.test(working)) {
        const m = working.match(nextWeekRe);
        const d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + 7);
        dueDate = formatIsoDateLocal(d);
        working = working.replace(m[0], ' ');
      } else if (nextMonthRe.test(working)) {
        const m = working.match(nextMonthRe);
        const d = addMonthsClamped(baseDate, 1);
        dueDate = formatIsoDateLocal(d);
        working = working.replace(m[0], ' ');
      } else if (relWordRe.test(working)) {
        const m = working.match(relWordRe);
        const w = m[1].toLowerCase();
        const d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + (w === 'today' ? 0 : 1));
        dueDate = formatIsoDateLocal(d);
        working = working.replace(m[0], ' ');
      } else if (weekdayRe.test(working)) {
        const m = working.match(weekdayRe);
        const targetDow = WEEKDAY_MAP[m[2].toLowerCase()];
        if (targetDow !== undefined) {
          let delta = (targetDow - baseDate.getDay() + 7) % 7;
          if (delta === 0) delta = 7;
          const d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + delta);
          dueDate = formatIsoDateLocal(d);
          working = working.replace(m[0], ' ');
        }
      }
    }

    if (!dueDate && impliedTodayFromTonight) {
      dueDate = formatIsoDateLocal(baseDate);
    }
    if (!dueDate && repeat) dueDate = Repeating.firstDay(repeat, dueTime, refNow);
    return { working, dueDate, dueTime, repeat };
  }

  root.PolyKitTaskWhen = Object.freeze({ read, fromArabic });
  if (node) module.exports = root.PolyKitTaskWhen;
})(typeof window !== 'undefined' ? window : globalThis);

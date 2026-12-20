(function attachPolyKitSpotlight(global) {
  'use strict';

  const SPOTLIGHT_FILTER_DEFS = [
    {
      section: 'Search Filters',
      items: [
        { token: 'files:', label: 'files:', title: 'Inside File Contents', desc: 'Search text inside synced slides, PDFs & sheets' },
        { token: 'materials:', label: 'materials:', title: 'File & Material Names', desc: 'Search course materials & filenames' },
        { token: 'assign:', label: 'assign:', title: 'Assignments', desc: 'Assignments & submission status' },
        { token: 'course:', label: 'course:', title: 'Course Code', desc: 'Filter results by course (e.g. course:IT7001)' },
        { token: 'quiz:', label: 'quiz:', title: 'Quizzes', desc: 'Quizzes & close dates' },
        { token: 'task:', label: 'task:', title: 'Tasks & Exams', desc: 'Search your personal tasks & exams' },
        { token: 'tag:', label: 'tag:', title: 'Tags', desc: 'Notes and decks that share a tag' },
        { token: 'is:pending', label: 'is:pending', title: 'Pending Work', desc: 'Unsubmitted assignments' },
        { token: 'is:overdue', label: 'is:overdue', title: 'Overdue', desc: 'Past-due tasks & assignments' },
      ],
    },
    {
      section: 'Quick Create & Focus',
      items: [
        { token: '+task ', label: '+task', title: 'Create Task', desc: 'Natural language (+ auto-detects exams)' },
        { token: '+exam ', label: '+exam', title: 'Create Exam', desc: 'Forces task type to Exam' },
        { token: '+note ', label: '+note', title: 'Quick Note', desc: "A line in today's journal" },
        { token: '+pomo ', label: '+pomo', title: 'Start Pomodoro', desc: 'Presets (classic/deep/sprint), timings & goal' },
      ],
    },
  ];

  const SPOTLIGHT_SCOPES = {
    material: 'materials',
    materials: 'materials',
    mat: 'materials',
    mats: 'materials',
    file: 'files',
    files: 'files',
    assign: 'assignments',
    assigns: 'assignments',
    assignment: 'assignments',
    assignments: 'assignments',
    hw: 'assignments',
    homework: 'assignments',
    quiz: 'quizzes',
    quizzes: 'quizzes',
    task: 'tasks',
    tasks: 'tasks',
    todo: 'tasks',
    todos: 'tasks',
    view: 'views',
    views: 'views',
    go: 'views',
    tag: 'tags',
    tags: 'tags',
  };

  function parseSpotlightQuery(raw) {
    const tokens = String(raw || '').trim().split(/\s+/).filter(Boolean);
    let scope = null;
    let courseFilter = '';
    let statusFilter = '';
    const terms = [];

    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      const lower = tok.toLowerCase();
      const colonIdx = lower.indexOf(':');
      if (colonIdx > 0) {
        const key = lower.slice(0, colonIdx);
        const val = tok.slice(colonIdx + 1);
        const valLower = val.toLowerCase();

        const addonScope = (global.PolyKitAddonSlots?.spotlightScopes?.() || []).find((s) => s.id === key || s.aliases?.includes?.(key));
        if (SPOTLIGHT_SCOPES[key] || addonScope) { scope = SPOTLIGHT_SCOPES[key] || addonScope.id; if (val) terms.push(valLower); continue; }
        if (key === 'course' || key === 'courses' || key === 'in') {
          if (val) {
            courseFilter = valLower;
          } else if (i + 1 < tokens.length && !tokens[i + 1].includes(':')) {
            courseFilter = tokens[++i].toLowerCase();
          } else if (key === 'course' || key === 'courses') {
            scope = 'courses';
          }
          continue;
        }
        if (key === 'status' || key === 'is') {
          if (valLower) statusFilter = valLower;
          continue;
        }
      }
      terms.push(lower);
    }

    return { scope, courseFilter, statusFilter, terms };
  }

  function applyFilterTokenToQuery(currentQuery, token) {
    const tok = String(token || '');
    const cur = String(currentQuery || '').trim();
    if (tok.startsWith('+')) {
      return tok;
    }

    const strippedCmd = cur.startsWith('+') ? '' : cur;
    if (!strippedCmd) {
      if (tok.toLowerCase() === 'course:') return 'course:';
      return tok.endsWith(':') ? `${tok} ` : `${tok} `;
    }

    const rawTokens = strippedCmd.split(/\s+/).filter(Boolean);
    const tokLower = tok.toLowerCase();
    const colonIdx = tokLower.indexOf(':');
    const tokKey = colonIdx > 0 ? tokLower.slice(0, colonIdx) : '';

    if (tokKey && SPOTLIGHT_SCOPES[tokKey]) {
      const rest = rawTokens.filter((t) => {
        const ci = t.indexOf(':');
        if (ci <= 0) return true;
        const k = t.slice(0, ci).toLowerCase();
        return !SPOTLIGHT_SCOPES[k];
      });
      return `${tok} ${rest.join(' ')}`.trimEnd() + (rest.length ? '' : ' ');
    }

    if (tokKey === 'course') {
      const hasCourse = rawTokens.some((t) => /^(course|courses|in):/i.test(t));
      if (hasCourse) return strippedCmd;
      return `${strippedCmd} ${tok}`.trimEnd();
    }

    if (tokKey === 'is') {
      const rest = rawTokens.filter((t) => !/^(is|status):/i.test(t));
      return `${rest.join(' ')} ${tok} `.replace(/^\s+/, '');
    }

    if (!strippedCmd.toLowerCase().includes(tokLower)) {
      return `${strippedCmd} ${tok} `;
    }
    return strippedCmd;
  }

  function detectSpotlightCommand(raw) {
    const src = String(raw || '').replace(/^\s+/, '');
    if (!src.startsWith('+')) return null;

    if (/^\+exam(?:\s+|$)/i.test(src)) {
      return { kind: 'task', forceExam: true, body: src.replace(/^\+exam\s*/i, '') };
    }
    if (/^\+tasks?(?:\s+|$)/i.test(src)) {
      return { kind: 'task', forceExam: false, body: src.replace(/^\+tasks?\s*/i, '') };
    }
    if (/^\+\s+/.test(src)) {
      return { kind: 'task', forceExam: false, body: src.replace(/^\+\s+/, '') };
    }
    if (/^\+(?:pomo|pomodoro)(?:\s+|$)/i.test(src)) {
      return { kind: 'pomo', body: src.replace(/^\+(?:pomo|pomodoro)\s*/i, '') };
    }
    if (/^\+notes?(?:\s+|$)/i.test(src)) {
      return { kind: 'note', body: src.replace(/^\+notes?\s*/i, '') };
    }
    if (/^\+$/.test(src) || /^\+(?:n|no|not|t|ta|tas|e|ex|exa|p|po|pom|pomo|pomod|pomodo|pomodor)$/i.test(src)) {
      return { kind: 'menu', prefix: src.toLowerCase() };
    }
    return null;
  }

  // =========================================================================
  // DATE & TIME HELPERS
  // =========================================================================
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
  // DYNAMIC COURSE DETECTION (PREFIX, FUZZY, 2-LETTER TERMS, ANTI-NOISE)
  // =========================================================================
  const ENGLISH_2LETTER_STOPWORDS = new Set([
    'am', 'an', 'as', 'at', 'be', 'by', 'do', 'go', 'he', 'hi', 'if', 'in',
    'is', 'me', 'my', 'no', 'of', 'oh', 'ok', 'on', 'or', 'so', 'to', 'up',
    'us', 'we',
  ]);

  const IT_PRONOUN_PREV_WORDS = new Set([
    'about', 'after', 'at', 'before', 'bring', 'by', 'call', 'check', 'clean',
    'complete', 'cover', 'did', 'do', 'does', 'done', 'download', 'edit',
    'email', 'end', 'explain', 'fail', 'file', 'find', 'finish', 'fix', 'for',
    'forget', 'from', 'get', 'give', 'got', 'handle', 'has', 'have', 'in',
    'into', 'is', 'keep', 'learn', 'leave', 'like', 'make', 'mark', 'miss',
    'need', 'of', 'on', 'open', 'pack', 'pass', 'post', 'practice', 'prepare',
    'print', 'push', 'put', 'read', 'record', 'redo', 'resubmit', 'retake',
    'review', 'revise', 'run', 'save', 'see', 'send', 'set', 'share', 'show',
    'skip', 'solve', 'start', 'stop', 'study', 'submit', 'take', 'test', 'to',
    'try', 'turn', 'understand', 'update', 'upload', 'use', 'verify', 'view',
    'want', 'was', 'watch', 'with', 'without', 'write',
  ]);

  const IT_PRONOUN_NEXT_WORDS = new Set([
    'again', 'all', 'always', 'before', 'by', 'can', 'comes', 'could', 'did',
    'does', 'done', 'ends', 'falls', 'feels', 'gets', 'goes', 'had', 'happens',
    'has', 'helps', 'is', 'lands', 'looks', 'may', 'might', 'must', 'needs',
    'now', 'opens', 'out', 'quickly', 'really', 'seems', 'should', 'soon',
    'starts', 'still', 'takes', 'today', 'tomorrow', 'tonight', 'up', 'was',
    'will', 'works', 'would',
  ]);

  const COMMON_SHORT_NOISE = new Set([
    'all', 'and', 'any', 'are', 'bad', 'big', 'but', 'buy', 'can', 'car',
    'day', 'did', 'doc', 'due', 'end', 'err', 'etc', 'faq', 'far', 'few',
    'fix', 'for', 'fun', 'get', 'got', 'had', 'has', 'have', 'her', 'him',
    'his', 'how', 'inc', 'job', 'key', 'let', 'lot', 'low', 'man', 'may',
    'mid', 'min', 'msg', 'new', 'not', 'now', 'off', 'old', 'one', 'our',
    'out', 'own', 'pay', 'pdf', 'per', 'png', 'ppt', 'pre', 'pro', 'put',
    'ran', 'raw', 'red', 'ref', 'req', 'run', 'sat', 'saw', 'say', 'see',
    'set', 'she', 'sit', 'six', 'sun', 'tab', 'ten', 'the', 'tmp', 'too',
    'top', 'try', 'two', 'txt', 'url', 'use', 'via', 'vid', 'was', 'way',
    'who', 'why', 'win', 'won', 'yes', 'yet', 'you', 'zip',
  ]);

  const COURSE_TITLE_STOPWORDS = new Set([
    'and', 'for', 'the', 'with', 'into', 'from', 'of', 'in', 'to', 'on', 'at',
    'by', 'as', 'an', 'or', 'via', 'using', 'through', 'introduction', 'intro',
    'course', 'module', 'level', 'part',
  ]);

  const TASK_ACTION_WORDS = new Set([
    'exam', 'exams', 'midterm', 'midterms', 'final', 'finals', 'quiz', 'quizzes',
    'assignment', 'assignments', 'homework', 'lab', 'labs', 'report', 'essay',
    'project', 'presentation', 'submit', 'submission', 'finish', 'complete',
    'review', 'study', 'revise', 'revision', 'read', 'reading', 'write',
    'writing', 'prepare', 'prep', 'slides', 'notes', 'chapter', 'week',
    'sheet', 'worksheet', 'lecture', 'tutorial', 'practice', 'test', 'paper',
    'draft', 'viva', 'oral', 'practical', 'meeting', 'call', 'email', 'send',
    'check', 'fix', 'update', 'create', 'build', 'make', 'work', 'task',
    'todo', 'high', 'low', 'urgent', 'asap', 'normal', 'medium', 'priority',
  ]);

  const NON_COURSE_CODE_PREFIXES = new Set([
    'lab', 'page', 'pg', 'room', 'rm', 'week', 'wk', 'part', 'step', 'ch',
    'chap', 'unit', 'sec', 'fig', 'ex', 'no', 'num', 'year', 'yr', 'slide',
    'quiz', 'test', 'exam', 'task', 'hw', 'mod', 'ver', 'port', 'http', 'code',
    'item', 'line', 'case', 'form', 'rule', 'tier', 'day', 'min', 'max', 'top',
    'size', 'word', 'char', 'byte', 'bit', 'mb', 'gb', 'kb', 'px', 'ms', 'fps',
    'hz', 'rpm', 'crn',
  ]);

  function stripPlural(w) {
    const s = String(w || '').toLowerCase();
    if (s.length <= 3 || s.endsWith('ss') || s.endsWith('us') || s.endsWith('is')) return s;
    if (s.endsWith('ies') && s.length > 4) return `${s.slice(0, -3)}y`;
    if (s.endsWith('es') && s.length > 4 && /(?:sh|ch|x|z|s)es$/.test(s)) return s.slice(0, -2);
    if (s.endsWith('s') && s.length > 3) return s.slice(0, -1);
    return s;
  }

  function editDistanceMax1(a, b) {
    if (a === b) return 0;
    const la = a.length;
    const lb = b.length;
    if (Math.abs(la - lb) > 1) return 2;
    let i = 0;
    let j = 0;
    let edits = 0;
    while (i < la && j < lb) {
      if (a[i] === b[j]) {
        i += 1;
        j += 1;
      } else {
        edits += 1;
        if (edits > 1) return 2;
        if (la > lb) i += 1;
        else if (lb > la) j += 1;
        else {
          i += 1;
          j += 1;
        }
      }
    }
    if (i < la || j < lb) edits += 1;
    return edits;
  }

  function extractBaseCourseCode(raw) {
    const s = String(raw || '').toUpperCase().trim();
    const m = s.match(/\b([A-Z]{2,5})\s*-?\s*(\d{3,4}[A-Z]?)\b/);
    if (m) return `${m[1]}${m[2]}`;
    return s.split(/[\s\-_]/)[0] || s;
  }

  function buildCourseIndex(courses = []) {
    const entries = (Array.isArray(courses) ? courses : [])
      .map((c) => {
        const shortRaw = String(
          c?.shortname ||
            c?.courseCode ||
            (c?.subject && c?.courseNumber ? `${c.subject}${c.courseNumber}` : '')
        ).trim();
        const fullRaw = String(c?.fullname || c?.title || '').trim();
        if (!shortRaw && !fullRaw) return null;
        const code = extractBaseCourseCode(shortRaw || fullRaw);

        // Strip leading course code + optional section suffix (e.g. "IT6012-01 - ") without consuming title words
        const codeMatch = code.match(/^([A-Za-z]+)(\d+[A-Za-z]?)$/);
        const codePat = codeMatch
          ? `${codeMatch[1]}\\s*-?\\s*${codeMatch[2]}`
          : code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const cleanedFull = fullRaw
          .replace(new RegExp(`^\\s*${codePat}(?:[-_][A-Za-z0-9]{1,6}|\\s+(?:S|SEC|G|L)\\d{1,3})?\\s*(?:[-:|]+\\s*|\\s+|$)`, 'i'), '')
          .replace(/\b[A-Za-z]{2,5}\s*-?\s*\d{3,4}[A-Za-z]?\b/g, ' ');

        const rawTokens = cleanedFull
          .toLowerCase()
          .split(/[\s\/\-_,.:;()&+]+/)
          .filter(Boolean);

        const contentWords = [];
        const seenContent = new Set();

        for (const w of rawTokens) {
          if (w.length < 2) continue;
          if (/^\d+$/.test(w)) continue;
          if (/^(?:i|ii|iii|iv|vi|vii|viii|ix|x)$/i.test(w)) continue;
          if (ENGLISH_2LETTER_STOPWORDS.has(w)) continue;
          if (COURSE_TITLE_STOPWORDS.has(w)) continue;

          if (!seenContent.has(w)) {
            seenContent.add(w);
            contentWords.push(w);
          }
        }

        const acronyms = new Set();
        const addAcronym = (list) => {
          if (list.length < 2) return;
          const acr = list.map((w) => w[0]).join('');
          if (acr.length >= 2 && acr.length <= 5 && !ENGLISH_2LETTER_STOPWORDS.has(acr) && !COMMON_SHORT_NOISE.has(acr)) {
            acronyms.add(acr);
          }
        };
        addAcronym(contentWords);
        if (contentWords.length >= 3) {
          addAcronym(contentWords.slice(0, 2));
        }
        const nonArticleRaw = rawTokens.filter(
          (w) => w.length >= 2 && !['and', 'of', 'for', 'the', 'to', 'in', 'on', 'at', 'with', 'from', 'into', 'an', 'or', 'by'].includes(w)
        );
        addAcronym(nonArticleRaw);

        const bigrams = new Set();
        for (let i = 0; i < contentWords.length - 1; i++) {
          bigrams.add(`${contentWords[i]} ${contentWords[i + 1]}`);
        }

        return {
          code,
          shortname: shortRaw,
          fullname: fullRaw,
          contentWords,
          acronyms: [...acronyms],
          bigrams,
        };
      })
      .filter(Boolean);

    const docFreq = new Map();
    for (const entry of entries) {
      const unique = new Set(entry.contentWords);
      for (const w of unique) {
        docFreq.set(w, (docFreq.get(w) || 0) + 1);
      }
    }
    return { entries, docFreq };
  }

  function matchCourseInText(text, courses = []) {
    const { entries: idx, docFreq } = buildCourseIndex(courses);
    const rawStr = String(text || '');

    // 1. Explicit course:CODE, in:CODE, or #CODE
    const explicitTag = rawStr.match(/(?:^|\s)(?:course:|in:|#)([A-Za-z]{2,5}-?\d{3,4}[A-Za-z]?|[A-Za-z0-9_-]{3,16})(?=\s|$)/i);
    if (explicitTag) {
      const token = explicitTag[1];
      const norm = extractBaseCourseCode(token);
      const found = idx.find(
        (c) => c.code.toLowerCase() === norm.toLowerCase() || c.shortname.toLowerCase().includes(token.toLowerCase())
      );
      return {
        code: found ? found.code : norm,
        stripPattern: explicitTag[0],
        matchedFrom: 'tag',
        fullname: found?.fullname || '',
      };
    }

    // 2A. Course code matching an enrolled course (allows optional space/dash like "IT 6011" or "IT6011")
    const enrolledCodeRe = /(?:^|\s)([A-Za-z]{2,5}\s?-?\s?\d{3,4}[A-Za-z]?)(?=\s|$|[.,!?;:])/g;
    let mCode;
    while ((mCode = enrolledCodeRe.exec(rawStr)) !== null) {
      const norm = extractBaseCourseCode(mCode[1]);
      const found = idx.find((c) => c.code.toLowerCase() === norm.toLowerCase());
      if (found) {
        return {
          code: found.code,
          stripPattern: mCode[0],
          matchedFrom: 'code',
          fullname: found.fullname,
        };
      }
    }

    // 2B. Un-enrolled explicit course code (no space allowed, exclude "lab101"/"page250"/"room204")
    const strictCodeRe = /(?:^|\s)([A-Za-z]{2,5}-?\d{3,4}[A-Za-z]?)(?=\s|$|[.,!?;:])/g;
    while ((mCode = strictCodeRe.exec(rawStr)) !== null) {
      const rawTok = mCode[1];
      const prefixLetters = rawTok.match(/^([A-Za-z]+)/)?.[1]?.toLowerCase() || '';
      if (NON_COURSE_CODE_PREFIXES.has(prefixLetters)) continue;
      // Require either 4 digits (IT7001), dash (CS-101), or uppercase prefix (CS101) for 3-digit codes
      const hasFourDigits = /\d{4}/.test(rawTok);
      const hasDash = rawTok.includes('-');
      const isUpper = /^[A-Z]{2,5}\d{3,4}[A-Z]?$/.test(rawTok);
      if (!hasFourDigits && !hasDash && !isUpper) continue;
      const norm = extractBaseCourseCode(rawTok);
      return {
        code: norm,
        stripPattern: mCode[0],
        matchedFrom: 'code',
        fullname: '',
      };
    }

    // 3. Dynamic title / prefix / fuzzy / acronym matching (zero hardcoded synonym maps)
    const rawParts = rawStr
      .split(/[\s\/\-_,.:;()&+]+/)
      .filter(Boolean);
    const inputWords = [];
    for (let i = 0; i < rawParts.length; i++) {
      const rawTok = rawParts[i];
      const w = rawTok.toLowerCase();
      if (w.length < 2 || /^\d+$/.test(w)) continue;
      if (ENGLISH_2LETTER_STOPWORDS.has(w) || TASK_ACTION_WORDS.has(w)) continue;
      if (w === 'it') {
        const prev = i > 0 ? rawParts[i - 1].toLowerCase() : '';
        const next = i + 1 < rawParts.length ? rawParts[i + 1].toLowerCase() : '';
        if (rawTok === 'it' && (IT_PRONOUN_PREV_WORDS.has(prev) || IT_PRONOUN_NEXT_WORDS.has(next))) {
          continue;
        }
      }
      inputWords.push(w);
    }

    if (!inputWords.length || !idx.length) {
      return { code: '', stripPattern: null, matchedFrom: null, fullname: '' };
    }

    const inputBigrams = new Set();
    for (let i = 0; i < inputWords.length - 1; i++) {
      inputBigrams.add(`${inputWords[i]} ${inputWords[i + 1]}`);
    }

    let best = null;
    for (const c of idx) {
      let score = 0;
      const matchedDistinct = new Set();

      for (const tok of inputWords) {
        const tokStem = stripPlural(tok);
        let tokBest = 0;
        let matchedKey = '';

        // Check exact content words
        for (const w of c.contentWords) {
          const wStem = stripPlural(w);
          if (tok === w || tokStem === wStem) {
            const basePts = w.length <= 3 ? 5.5 : 6.0;
            const uniqBonus = docFreq.get(w) === 1 ? 1.5 : 0;
            const pts = basePts + uniqBonus;
            if (pts > tokBest) {
              tokBest = pts;
              matchedKey = `d:${w}`;
            }
          }
        }

        // Check generated acronyms (e.g. "os", "it", "hrm", "dbms")
        if (tokBest < 5.0 && c.acronyms.includes(tok)) {
          tokBest = 5.0;
          matchedKey = `a:${tok}`;
        }

        // Dynamic prefix match on all content words (e.g. "info" -> "information", "sec" -> "security", "eco" -> "economics")
        if (tokBest === 0 && tok.length >= 3 && !(tok.length === 3 && COMMON_SHORT_NOISE.has(tok))) {
          for (const w of c.contentWords) {
            if (w.length > tok.length && (w.startsWith(tok) || (tokStem.length >= 3 && w.startsWith(tokStem)))) {
              const pts = tok.length >= 4 ? 4.5 : 4.0;
              if (pts > tokBest) {
                tokBest = pts;
                matchedKey = `d:${w}`;
              }
            }
          }
        }

        // 1-edit typo tolerance on content words (length >= 5, same initial)
        if (tokBest === 0 && tok.length >= 5) {
          for (const w of c.contentWords) {
            if (w.length >= 5 && w[0] === tok[0] && editDistanceMax1(tok, w) <= 1) {
              tokBest = 4.0;
              matchedKey = `d:${w}`;
              break;
            }
          }
        }

        if (tokBest > 0 && !matchedDistinct.has(matchedKey)) {
          matchedDistinct.add(matchedKey);
          score += tokBest;
        }
      }

      if (matchedDistinct.size >= 2) {
        score += 3.0;
      }
      for (const bg of c.bigrams) {
        if (inputBigrams.has(bg)) {
          score += 2.0;
          break;
        }
      }

      if (score >= 4.0) {
        if (
          !best ||
          score > best.score ||
          (score === best.score && matchedDistinct.size > best.matchedCount)
        ) {
          best = {
            code: c.code,
            score,
            matchedCount: matchedDistinct.size,
            fullname: c.fullname,
          };
        }
      }
    }

    if (best) {
      return { code: best.code, stripPattern: null, matchedFrom: 'nickname', fullname: best.fullname };
    }
    return { code: '', stripPattern: null, matchedFrom: null, fullname: '' };
  }

  // =========================================================================
  // NATURAL-LANGUAGE TASK & EXAM PARSER
  // =========================================================================
  function parseSpotlightTaskInput(body, { forceExam = false, courses = [], now = new Date() } = {}) {
    const refNow = now instanceof Date && !Number.isNaN(now.getTime()) ? new Date(now.getTime()) : new Date();
    let working = ` ${String(body || '').trim()} `;

    // 1. Priority extraction
    let priority = 'normal';
    const highPatterns = [
      /(?:^|\s)(?:!high|!urgent|!!+|p1|prio(?:rity)?:\s*high|high\s+priority|\burgent\b|\basap\b)(?=\s|$|[.,!?;:])/i,
      /(?:,\s*|\s+-\s+|\s+)(?:priority\s+high|high\s+prio)(?=\s|$|[.,!?;:])/i,
    ];
    const lowPatterns = [
      /(?:^|\s)(?:!low|p3|prio(?:rity)?:\s*low|low\s+priority)(?=\s|$|[.,!?;:])/i,
      /(?:,\s*|\s+-\s+|\s+)(?:priority\s+low|low\s+prio)(?=\s|$|[.,!?;:])/i,
    ];
    const normPatterns = [
      /(?:^|\s)(?:!normal|!medium|p2|prio(?:rity)?:\s*(?:normal|medium)|(?:normal|medium)\s+priority)(?=\s|$|[.,!?;:])/i,
    ];

    for (const re of highPatterns) {
      if (re.test(working)) {
        priority = 'high';
        working = working.replace(re, ' ');
      }
    }
    if (priority === 'normal') {
      for (const re of lowPatterns) {
        if (re.test(working)) {
          priority = 'low';
          working = working.replace(re, ' ');
        }
      }
    }
    for (const re of normPatterns) {
      if (re.test(working)) {
        working = working.replace(re, ' ');
      }
    }

    // 2. Time extraction (does NOT match bare numbers like "Lab 5")
    let dueTime = '';
    const ampmRe = /(?:^|\s)(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)(?=\s|$|[.,!?;:])/i;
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

    // 3. Date extraction (most specific composite phrases FIRST)
    let dueDate = '';
    const baseDate = new Date(refNow.getFullYear(), refNow.getMonth(), refNow.getDate());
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

    // 4. Course extraction (code or dynamic title/prefix/acronym/fuzzy match)
    const courseMatch = matchCourseInText(working, courses);
    const courseCode = courseMatch.code || '';
    if (courseMatch.stripPattern) {
      const cleanLeftover = working.replace(courseMatch.stripPattern, ' ').replace(/\s+/g, ' ').trim();
      if (cleanLeftover.length > 0) {
        working = ` ${cleanLeftover} `;
      }
    }

    // 5. Exam keyword auto-detection
    const examKeywordRe = /\b(exam|exams|midterm|mid-term|midterms|final|finals|viva|mock\s+exam|lab\s+exam|practical\s+exam|oral\s+exam)\b/i;
    const keywordExam = examKeywordRe.test(body) || examKeywordRe.test(working);
    const isExam = Boolean(forceExam || keywordExam);
    const examDetectedBy = forceExam ? 'command' : keywordExam ? 'keyword' : null;

    // 6. Clean dangling prepositions / connectors iteratively
    let title = working.replace(/\s+/g, ' ').trim();
    let prevTitle = '';
    while (title && title !== prevTitle) {
      prevTitle = title;
      title = title
        .replace(/^(?:at|on|by|due|before|for|of|in|[-,:;]+)\s+/i, '')
        .replace(/\s+(?:at|on|by|due|before|for|of|in|[-,:;]+)$/i, '')
        .replace(/\s+/g, ' ')
        .trim();
    }

    if (!title && courseCode) {
      title = isExam ? `${courseCode} Exam` : `${courseCode} Task`;
    }
    if (title) {
      title = title.charAt(0).toUpperCase() + title.slice(1);
    }

    return {
      title,
      courseCode,
      courseName: courseMatch.fullname || '',
      dueDate,
      dueTime,
      priority,
      isExam,
      examDetectedBy,
    };
  }

  // =========================================================================
  // NATURAL-LANGUAGE POMODORO PARSER
  // =========================================================================
  function clampNum(v, min, max, fallback) {
    const n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, Math.round(n)));
  }

  function parseUnitDurationToMinutes(numStr, unitStr) {
    const n = Number(numStr);
    if (!Number.isFinite(n) || n <= 0) return null;
    const u = String(unitStr || '').toLowerCase();
    if (u.startsWith('h')) return Math.round(n * 60);
    return Math.round(n);
  }

  function parseSpotlightPomoInput(body, savedConfig = {}) {
    const base = {
      focus_minutes: clampNum(savedConfig.focus_minutes, 1, 180, 25),
      short_break_minutes: clampNum(savedConfig.short_break_minutes, 1, 60, 5),
      long_break_minutes: clampNum(savedConfig.long_break_minutes, 1, 90, 15),
      cycles_before_long_break: clampNum(savedConfig.cycles_before_long_break, 1, 12, 4),
    };

    let working = ` ${String(body || '').trim()} `;
    let presetName = '';
    let focus_minutes = base.focus_minutes;
    let short_break_minutes = base.short_break_minutes;
    let long_break_minutes = base.long_break_minutes;
    let cycles_before_long_break = base.cycles_before_long_break;
    let focusExplicit = false;

    const DUR_UNIT = '(?:h|hr|hrs|hour|hours|m|min|mins|minute|minutes)';
    const LB_KW = '(?:long\\s+(?:break|rest|pause|off)|long|lb)';
    const SB_KW = '(?:short\\s+(?:break|rest|pause|off)|break|rest|pause|off|cooldown|chill|sb)';
    const FOC_KW = '(?:focus|study|work|on)';

    // 1. Presets (guarded against "deep learning", "deep dive", "sprint planning", etc.)
    const presetRe = /(?:^|\s)(classic|deep|sprint)(?:\s+(?:mode|preset))?(?!\s+(?:learning|neural|dive|planning|retro|review|music|literature|history|work|thoughts|thinking))(?=\s|$|[.,!?;:])/i;
    const mPreset = working.match(presetRe);
    if (mPreset) {
      const p = mPreset[1].toLowerCase();
      if (p === 'classic') {
        focus_minutes = 25;
        short_break_minutes = 5;
        long_break_minutes = 15;
        presetName = 'Classic';
      } else if (p === 'deep') {
        focus_minutes = 50;
        short_break_minutes = 10;
        long_break_minutes = 20;
        presetName = 'Deep';
      } else if (p === 'sprint') {
        focus_minutes = 15;
        short_break_minutes = 3;
        long_break_minutes = 10;
        presetName = 'Sprint';
      }
      focusExplicit = true;
      working = working.replace(mPreset[0], ' ');
    }

    // 2. Slash timings: 50/10, 50/10/20, 50m/10m, 25m / 5m / 15m
    const slashRe = /(?:^|\s)(\d{1,3})\s*(?:m|min|mins)?\s*\/\s*(\d{1,2})\s*(?:m|min|mins)?(?:\s*\/\s*(\d{1,2})\s*(?:m|min|mins)?)?(?=\s|$|[.,!?;:])/i;
    const mSlash = working.match(slashRe);
    if (mSlash) {
      focus_minutes = clampNum(mSlash[1], 1, 180, focus_minutes);
      short_break_minutes = clampNum(mSlash[2], 1, 60, short_break_minutes);
      if (mSlash[3]) {
        long_break_minutes = clampNum(mSlash[3], 1, 90, long_break_minutes);
      }
      focusExplicit = true;
      presetName = '';
      working = working.replace(mSlash[0], ' ');
    }

    // 3. Cycles: "4 cycles", "cycles 4", "4x", "x4", "4 rounds"
    const cyclesPostRe = /(?:^|\s)(?:(?:and|with)\s+)?(\d{1,2})\s*(?:cycles?|rounds?|sessions?|x)(?=\s|$|[.,!?;:])/i;
    const cyclesPreRe = /(?:^|\s)(?:(?:and|with)\s+)?(?:cycles?|rounds?|x)\s*[:=]?\s*(\d{1,2})(?=\s|$|[.,!?;:])/i;
    const mCycPost = working.match(cyclesPostRe);
    const mCycPre = !mCycPost ? working.match(cyclesPreRe) : null;
    if (mCycPost) {
      cycles_before_long_break = clampNum(mCycPost[1], 1, 12, cycles_before_long_break);
      working = working.replace(mCycPost[0], ' ');
    } else if (mCycPre) {
      cycles_before_long_break = clampNum(mCycPre[1], 1, 12, cycles_before_long_break);
      working = working.replace(mCycPre[0], ' ');
    }

    // 4. Long break BEFORE short break (e.g. "20m long rest", "long break 20", "lb 25")
    const lbPreRe = new RegExp(
      `(?:^|\\s)(?:(?:and|with)\\s+)?${LB_KW}\\s*(?:of|:|=)?\\s*(\\d+(?:\\.\\d+)?)\\s*(${DUR_UNIT})?(?=\\s|$|[.,!?;:])`,
      'i'
    );
    const lbPostRe = new RegExp(
      `(?:^|\\s)(?:(?:and|with)\\s+)?(\\d+(?:\\.\\d+)?)\\s*(${DUR_UNIT})?\\s*${LB_KW}(?=\\s|$|[.,!?;:])`,
      'i'
    );
    const mLbPre = working.match(lbPreRe);
    const mLbPost = !mLbPre ? working.match(lbPostRe) : null;
    if (mLbPre) {
      const mins = parseUnitDurationToMinutes(mLbPre[1], mLbPre[2]);
      if (mins !== null) {
        long_break_minutes = clampNum(mins, 1, 90, long_break_minutes);
        presetName = '';
        working = working.replace(mLbPre[0], ' ');
      }
    } else if (mLbPost) {
      const mins = parseUnitDurationToMinutes(mLbPost[1], mLbPost[2]);
      if (mins !== null) {
        long_break_minutes = clampNum(mins, 1, 90, long_break_minutes);
        presetName = '';
        working = working.replace(mLbPost[0], ' ');
      }
    }

    // 5. Short break BEFORE focus (e.g. "10 minutes rest", "rest 10m", "5m off", "10 min break")
    const sbPostRe = new RegExp(
      `(?:^|\\s)(?:(?:and|with)\\s+)?(\\d+(?:\\.\\d+)?)\\s*(${DUR_UNIT})?\\s*${SB_KW}(?=\\s|$|[.,!?;:])`,
      'i'
    );
    const sbPreRe = new RegExp(
      `(?:^|\\s)(?:(?:and|with)\\s+)?${SB_KW}\\s*(?:of|:|=)?\\s*(\\d+(?:\\.\\d+)?)\\s*(${DUR_UNIT})?(?=\\s|$|[.,!?;:])`,
      'i'
    );
    const mSbPost = working.match(sbPostRe);
    const mSbPre = !mSbPost ? working.match(sbPreRe) : null;
    if (mSbPost) {
      const mins = parseUnitDurationToMinutes(mSbPost[1], mSbPost[2]);
      if (mins !== null) {
        short_break_minutes = clampNum(mins, 1, 60, short_break_minutes);
        presetName = '';
        working = working.replace(mSbPost[0], ' ');
      }
    } else if (mSbPre) {
      const mins = parseUnitDurationToMinutes(mSbPre[1], mSbPre[2]);
      if (mins !== null) {
        short_break_minutes = clampNum(mins, 1, 60, short_break_minutes);
        presetName = '';
        working = working.replace(mSbPre[0], ' ');
      }
    }

    // 6. Focus duration (composite "1h 30m", labeled "focus 45", "20 minutes focus", or unit "20 minutes", "1.5 hours")
    const focusCompositeRe = new RegExp(
      `(?:^|\\s)(?:${FOC_KW}\\s*(?:for|of|:|=)?\\s*)?(\\d+)\\s*(?:h|hr|hrs|hour|hours)\\s*(?:and\\s+)?(\\d{1,2})\\s*(?:m|min|mins|minute|minutes)?(?:\\s+${FOC_KW})?(?=\\s|$|[.,!?;:])`,
      'i'
    );
    const focusPreLabelRe = new RegExp(
      `(?:^|\\s)${FOC_KW}\\s*(?:for|of|:|=)?\\s*(\\d+(?:\\.\\d+)?)\\s*(${DUR_UNIT})?(?=\\s|$|[.,!?;:])`,
      'i'
    );
    const focusPostLabelRe = new RegExp(
      `(?:^|\\s)(\\d+(?:\\.\\d+)?)\\s*(${DUR_UNIT})?\\s*${FOC_KW}(?=\\s|$|[.,!?;:])`,
      'i'
    );
    const focusUnitOnlyRe = new RegExp(
      `(?:^|\\s)(\\d+(?:\\.\\d+)?)\\s*(${DUR_UNIT})(?=\\s|$|[.,!?;:])`,
      'i'
    );

    const mComp = working.match(focusCompositeRe);
    if (mComp) {
      const mins = Number(mComp[1]) * 60 + Number(mComp[2]);
      focus_minutes = clampNum(mins, 1, 180, focus_minutes);
      focusExplicit = true;
      presetName = '';
      working = working.replace(mComp[0], ' ');
    } else {
      const mPre = working.match(focusPreLabelRe);
      const mPost = !mPre ? working.match(focusPostLabelRe) : null;
      const mUnit = !mPre && !mPost ? working.match(focusUnitOnlyRe) : null;
      const matched = mPre || mPost || mUnit;
      if (matched) {
        const mins = parseUnitDurationToMinutes(matched[1], matched[2]);
        if (mins !== null) {
          focus_minutes = clampNum(mins, 1, 180, focus_minutes);
          focusExplicit = true;
          presetName = '';
          working = working.replace(matched[0], ' ');
        }
      }
    }

    // 7. Leading bare number fallback for focus minutes (e.g. "+pomo 45 IT7001", avoids "week 4" or "chapter 3")
    if (!focusExplicit) {
      const bareNumRe = /^\s*(\d{1,3})(?=\s|$)/;
      const mBare = working.match(bareNumRe);
      if (mBare) {
        const val = Number(mBare[1]);
        if (val >= 1 && val <= 180) {
          focus_minutes = val;
          focusExplicit = true;
          presetName = '';
          working = working.replace(mBare[0], ' ');
        }
      }
    }

    // 8. Clean goal label: strip leftover connectors & intent intros like "to study for", "for", "goal:"
    let label = working.replace(/\s+/g, ' ').trim();
    const introCleanRe = /^(?:and|with|then|&|,|-|:|;|goal\s*:?|to\s+study(?:\s+for)?|to\s+revise(?:\s+for)?|to\s+focus(?:\s+on)?|to\s+work(?:\s+on)?|to\s+prepare(?:\s+for)?|to\s+review|studying(?:\s+for)?|revising(?:\s+for)?|focusing(?:\s+on)?|working(?:\s+on)?|preparing(?:\s+for)?|for|on|about)\s+/i;
    let prevLabel = '';
    while (label && label !== prevLabel) {
      prevLabel = label;
      label = label
        .replace(introCleanRe, '')
        .replace(/\s+(?:and|with|for|on|[,&\-:;]+)$/i, '')
        .trim();
    }
    label = label.slice(0, 60).trim();
    if (label) {
      label = label.charAt(0).toUpperCase() + label.slice(1);
    }

    return {
      label,
      presetName,
      focus_minutes,
      short_break_minutes,
      long_break_minutes,
      cycles_before_long_break,
    };
  }

  const api = {
    SPOTLIGHT_FILTER_DEFS,
    SPOTLIGHT_SCOPES,
    parseSpotlightQuery,
    applyFilterTokenToQuery,
    detectSpotlightCommand,
    parseSpotlightTaskInput,
    parseSpotlightPomoInput,
    buildCourseIndex,
    matchCourseInText,
  };

  global.PolyKitSpotlight = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);

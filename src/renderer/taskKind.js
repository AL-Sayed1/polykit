// Whether a typed task is an exam: "it6011 test" is one, "test the login page", "study for the it6011 test", "final report"
// and "midterm grades" are not. English words only, like the rest of what is read from a line. Pure (UMD), used by
// spotlightParser.js; tests/node/m158_typed_tasks.test.js holds the phrases it is measured against.
(function attachPolyKitTaskKind(root) {
  'use strict';

  const set = (words) => new Set(words.split(/\s+/).filter(Boolean));

  const SURE = set('exam exams examination examinations midterm midterms viva');
  const PERHAPS = set('test tests final finals mid');
  const isWord = (w) => SURE.has(w) || PERHAPS.has(w);

  // Getting ready for it, wherever the word stands before it.
  const READY = set(`study studying studied revise revising revision review reviewing prepare preparing prep practice practise
    practicing practising cram cramming memorize memorise recap summarize summarise`);
  // Doing something about it, as the first word.
  const DOING = set(`ask email mail message call text check find get buy print make create write read finish complete submit upload
    send book register pay sign schedule plan organize organise download watch start fix run debug build deploy verify remember
    bring pack collect pick return grade mark solve answer discuss talk meet help wait look see open share copy edit update install
    setup set add remove delete apply request confirm learn thank celebrate party sleep relax design implement refactor cancel
    when what where which who how why is are does did will can should if`);
  // It is only mentioned: "after the exam", "notes for the midterm", "past exam".
  const ABOUT = set('after before until till for about from during without no not post pre since past old previous sample');
  // What the exam word only describes: "exam timetable", "midterm project".
  const THING = set(`review revision prep preparation notes note summary questions question results result grade grades mark marks form
    forms schedule timetable guide papers sheet sheets fees fee registration pass permit answers answer key solutions solution
    topics outline plan calendar date dates time times seat location project report break season period draft essay assignment
    presentation feedback policy rules tips anxiety stress playlist snacks outfit bag supplies calculator pen pens ticket card cards
    flashcards deck decks practice exercises quiz quizzes meeting class session lecture tutorial workshop group email app website
    portal software booking appeal cancelled canceled postponed over done finished is was are will proposal inspection request`);
  const OTHER_TEST = set(`driving driver drivers blood covid pcr eye hearing pregnancy speed stress load unit integration regression
    smoke penetration pen user usability beta alpha ab drug fitness iq personality screen crash performance acceptance medical
    dental allergy api automated flaky`);
  const SPORT = set('semi league cup match football basketball volleyball handball cricket tennis champions nba fifa world euro copa gcc series show movie game grand');
  const COUNTED = set('part paper no number ch chapter chapters week weeks unit units lecture lectures section sections topic topics room hall');
  const PLACED = set('on in at for with covering about of');
  const isNumber = (w) => /^(?:\d+[a-z]?|[a-h]|i{1,3}|iv|v|vi|one|two|three)$/.test(w || '');

  const words = (title) => title
    .toLowerCase()
    .replace(/\bmid[\s-]+(terms?)\b/g, 'mid$1')
    .replace(/\bopen[\s-]+book\b/g, ' ')
    .replace(/(?<![\p{L}\p{N}])[a-z]{2,5}\s?-?\d{4}[a-z]?(?![\p{L}\p{N}])/gu, ' ') // the course does not change what it is
    .split(/[^\p{L}\p{N}']+/u)
    .filter(Boolean);

  /** Whether the exam word at `i` is what the task is, rather than something it is about. */
  function isEvent(list, i, known) {
    const word = list[i];
    const before = list.slice(0, i);
    const after = list.slice(i + 1);
    const next = after[0];
    const beside = before.at(-1);
    if (before.some((w) => READY.has(w)) || DOING.has(before[0]) || before.slice(-4).some((w) => ABOUT.has(w))) return false;
    if (OTHER_TEST.has(beside)) return false;
    if (THING.has(next)) return false;
    if (COUNTED.has(next) && !isNumber(after[1])) return false; // "exam week", but "exam week 12"
    if (SURE.has(word)) return true;

    const ends = !next || isNumber(next) || COUNTED.has(next);
    if (word === 'mid') return known && ends && before.length < 3;
    if (word.startsWith('final')) return !before.some((w) => SPORT.has(w)) && (known || before.length > 0) && (ends || PLACED.has(next));
    // "test": a verb when it opens the line and something follows, as in "test the login page"
    if (before.length) return ends || PLACED.has(next);
    if (!next) return known;
    if (ends) return true;
    return next === 'on' && (COUNTED.has(after[1]) || isNumber(after[1]));
  }

  /** `known`: the line also gave a course or a date. */
  function isExam(title, { known = false } = {}) {
    const list = words(title);
    return list.some((w, i) => isWord(w) && !isWord(list[i + 1]) && isEvent(list, i, known));
  }

  root.PolyKitTaskKind = Object.freeze({ isExam });
  if (typeof module !== 'undefined' && module.exports) module.exports = root.PolyKitTaskKind;
})(typeof window !== 'undefined' ? window : globalThis);

// Marking answers to Study Hub cards (UMD, pure). The one place that decides whether an answer is right and how much of
// it is: Practice, Exam Mode, printed decks and the question panel addons mount (core/questionPanel.js).
(function attachPolyKitAnswerCheck(global) {
  'use strict';

  function evaluateFormula(expr, varMap = {}) {
    let raw = String(expr ?? '').trim();
    if (!raw) return NaN;
    if (/^\s*-?\d+(?:\.\d+)?\s*$/.test(raw)) return Number(raw);
    const normalizedVars = {};
    for (const [k, v] of Object.entries(varMap || {})) {
      const cleanKey = String(k || '').replace(/^\{|\}$/g, '').trim().toLowerCase();
      if (cleanKey && Number.isFinite(Number(v))) normalizedVars[cleanKey] = Number(v);
    }
    raw = raw.replace(/\{([A-Za-z_][A-Za-z0-9_]*)\}/g, (_, name) => {
      const lower = String(name).toLowerCase();
      const val = Object.prototype.hasOwnProperty.call(normalizedVars, lower) ? normalizedVars[lower] : NaN;
      return Number.isFinite(val) ? `(${val})` : 'NaN';
    });
    const tokens = [];
    let i = 0;
    while (i < raw.length) {
      const ch = raw[i];
      if (/\s/.test(ch)) { i += 1; continue; }
      if (/[0-9.]/.test(ch)) {
        let num = '';
        while (i < raw.length && /[0-9.eE+-]/.test(raw[i])) {
          if ((raw[i] === '+' || raw[i] === '-') && !/[eE]/.test(raw[i - 1] || '')) break;
          num += raw[i];
          i += 1;
        }
        tokens.push({ t: 'num', v: Number(num) });
        continue;
      }
      if (/[A-Za-z_]/.test(ch)) {
        let id = '';
        while (i < raw.length && /[A-Za-z0-9_]/.test(raw[i])) { id += raw[i]; i += 1; }
        tokens.push({ t: 'id', v: id.toLowerCase() });
        continue;
      }
      if ('+-*/^(),'.includes(ch)) {
        tokens.push({ t: ch, v: ch });
        i += 1;
        continue;
      }
      return NaN;
    }

    let pos = 0;
    const peek = () => tokens[pos] || null;
    const consume = () => tokens[pos++];
    const FNS = {
      abs: Math.abs, sqrt: Math.sqrt, round: Math.round, floor: Math.floor, ceil: Math.ceil,
      sin: Math.sin, cos: Math.cos, tan: Math.tan, log: Math.log10 || Math.log, ln: Math.log,
      exp: Math.exp, pow: Math.pow, min: Math.min, max: Math.max,
    };

    function parseExpr() {
      let left = parseTerm();
      while (peek() && (peek().t === '+' || peek().t === '-')) {
        const op = consume().t;
        const right = parseTerm();
        left = op === '+' ? left + right : left - right;
      }
      return left;
    }
    function parseTerm() {
      let left = parseUnary();
      while (peek() && (peek().t === '*' || peek().t === '/')) {
        const op = consume().t;
        const right = parseUnary();
        left = op === '*' ? left * right : (right === 0 ? NaN : left / right);
      }
      return left;
    }
    // A power binds tighter than the minus before it: -2^2 is -4. The one after it is part of the power: 2^-1.
    function parseUnary() {
      if (peek() && (peek().t === '+' || peek().t === '-')) {
        const op = consume().t;
        const v = parseUnary();
        return op === '-' ? -v : v;
      }
      return parsePow();
    }
    function parsePow() {
      const base = parsePrimary();
      if (peek() && peek().t === '^') {
        consume();
        return Math.pow(base, parseUnary());
      }
      return base;
    }
    function parsePrimary() {
      const tok = peek();
      if (!tok) return NaN;
      if (tok.t === 'num') { consume(); return tok.v; }
      if (tok.t === 'id') {
        consume();
        if (tok.v === 'pi') return Math.PI;
        if (tok.v === 'e') return Math.E;
        if (tok.v === 'nan') return NaN;
        if (Object.prototype.hasOwnProperty.call(normalizedVars, tok.v)) return normalizedVars[tok.v];
        if (peek() && peek().t === '(' && FNS[tok.v]) {
          consume();
          const args = [];
          if (peek() && peek().t !== ')') {
            args.push(parseExpr());
            while (peek() && peek().t === ',') { consume(); args.push(parseExpr()); }
          }
          if (!peek() || peek().t !== ')') return NaN;
          consume();
          return FNS[tok.v](...args);
        }
        return NaN;
      }
      if (tok.t === '(') {
        consume();
        const val = parseExpr();
        if (!peek() || peek().t !== ')') return NaN;
        consume();
        return val;
      }
      return NaN;
    }

    const out = parseExpr();
    return pos === tokens.length ? out : NaN;
  }

  const RAISED = '⁰¹²³⁴⁵⁶⁷⁸⁹';
  const NUMBER = /^([+-]?)\s*([1-9]\d{0,2}(?:,\d{3})+(?:\.\d+)?|\d+(?:[.,]\d*)?|\.\d+)(?:e([+-]?\d+)|\s*[×x*·]\s*10\s*\^\s*\(?([+-]?\d+)\)?)?/i;

  /**
   * The number a text starts with, as people write one: -4, +5, .5, 1,000, 3,14, 6.02e23, 6.02 × 10^23 or 10²³.
   * → { value, rest } with what follows it (the unit), or null.
   */
  function readNumber(text) {
    const str = String(text ?? '').trim().replace(/[−–]/g, '-')
      .replace(/([×x*·]\s*10)([⁺⁻]?[⁰¹²³⁴⁵⁶⁷⁸⁹]+)/i, (_, ten, power) => `${ten}^${[...power].map((c) => (c === '⁻' ? '-' : c === '⁺' ? '' : RAISED.indexOf(c))).join('')}`);
    const m = NUMBER.exec(str);
    if (!m) return null;
    const digits = /,\d{3}(?:,|\.|$)/.test(m[2]) && /^[1-9]/.test(m[2]) ? m[2].replace(/,/g, '') : m[2].replace(',', '.');
    const value = Number(`${m[1]}${digits}e${m[3] ?? m[4] ?? 0}`);
    return Number.isFinite(value) ? { value, rest: str.slice(m[0].length).trim() } : null;
  }

  /** The number an answer written as text gives: a sum (1/2), a number with its unit, or the only number in it. NaN when unclear. */
  function numberFromText(text) {
    const str = String(text ?? '').split('=').pop().trim();
    const sum = evaluateFormula(str);
    if (Number.isFinite(sum)) return sum;
    const first = readNumber(str);
    if (first && !/^[\d.,/^*+-]|\s\d/.test(first.rest)) return first.value;
    const all = str.match(/[+-]?\d[\d.,]*/g) || [];
    return all.length === 1 ? readNumber(all[0])?.value ?? NaN : NaN;
  }

  /** A worked-out answer to show: 4 decimals, or 4 digits when it is too small for those (1.6e-19, never 0). */
  function roundAnswer(value, decimals = 4) {
    return Number(value && Math.abs(value) < 10 ** (2 - decimals) ? value.toPrecision(4) : value.toFixed(decimals));
  }

  function checkNumericInput(rawInput, expected, tolerance = 0.01, expectedUnit = '') {
    const str = String(rawInput ?? '').trim();
    if (!str || !Number.isFinite(Number(expected))) return { ok: false, parsed: NaN, unitOk: true };
    const typed = readNumber(str);
    const typedUnit = (typed?.rest || '').toLowerCase();
    const reqUnit = String(expectedUnit || '').trim().toLowerCase();
    // 1/2, 5-6 and 1.2.3 are not the number they start with.
    if (!typed || (typedUnit !== reqUnit && /^[\d.,/^*+-]/.test(typedUnit))) return { ok: false, parsed: NaN, unitOk: true };
    const val = typed.value;
    const unitOk = !reqUnit || !typedUnit || typedUnit === reqUnit;
    const tol = Math.max(0, Number.isFinite(Number(tolerance)) ? Number(tolerance) : 0.01);
    const numOk = Math.abs(val - Number(expected)) <= tol + 1e-9;
    return { ok: numOk && unitOk, parsed: val, unitOk };
  }

  function checkTextMatch(rawInput, acceptedList, caseSensitive = false) {
    const raw = String(rawInput ?? '').trim();
    if (!raw) return false;
    const val = caseSensitive ? raw : raw.toLowerCase();
    return (acceptedList || []).some((k) => {
      const target = String(k ?? '').trim();
      if (!target) return false;
      return (caseSensitive ? target : target.toLowerCase()) === val;
    });
  }

  // Canonical dropzone geometry parser supporting `coords` strings + `x`/`y` % fields
  function parseZoneGeometry(zone) {
    if (!zone) return { shape: 'circle', cx: 50, cy: 50, r: 7 };
    const rawShape = String(zone.shape || 'circle').toLowerCase();
    const shape = rawShape === 'rectangle' ? 'rect' : rawShape;
    const rawC = String(zone.coords || '').trim();
    const fallbackX = Number.isFinite(Number(zone.x)) ? Number(zone.x) : 50;
    const fallbackY = Number.isFinite(Number(zone.y)) ? Number(zone.y) : 50;

    if (shape === 'rect') {
      if (rawC.includes(';')) {
        const [p0, p1] = rawC.split(';');
        const [x, y] = (p0 || '').split(',').map(Number);
        const [w, h] = (p1 || '').split(',').map(Number);
        if ([x, y, w, h].every(Number.isFinite)) return { shape: 'rect', x, y, w, h };
      }
      return { shape: 'rect', x: fallbackX, y: fallbackY, w: Number(zone.w ?? 14), h: Number(zone.h ?? 10) };
    }

    if (shape === 'polygon') {
      const pts = rawC.split(';').map((pair) => {
        const [px, py] = pair.split(',').map(Number);
        return Number.isFinite(px) && Number.isFinite(py) ? [px, py] : null;
      }).filter(Boolean);
      if (pts.length >= 3) return { shape: 'polygon', points: pts };
    }

    if (rawC.includes(';')) {
      const [p0, rStr] = rawC.split(';');
      const [cx, cy] = (p0 || '').split(',').map(Number);
      const r = Number(rStr);
      if (Number.isFinite(cx) && Number.isFinite(cy)) {
        return { shape: 'circle', cx, cy, r: Number.isFinite(r) && r > 0 ? r : 7 };
      }
    } else if (rawC) {
      const nums = rawC.split(',').map(Number).filter(Number.isFinite);
      if (nums.length >= 2) {
        return { shape: 'circle', cx: nums[0], cy: nums[1], r: nums[2] && nums[2] > 0 ? nums[2] : 7 };
      }
    }
    return { shape: 'circle', cx: fallbackX, cy: fallbackY, r: Number(zone.r ?? 7) };
  }

  function pointInPolygon(px, py, pts) {
    if (!Array.isArray(pts) || pts.length < 3) return false;
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const xi = Number(pts[i][0]), yi = Number(pts[i][1]);
      const xj = Number(pts[j][0]), yj = Number(pts[j][1]);
      const intersect = ((yi > py) !== (yj > py)) && (px < ((xj - xi) * (py - yi)) / ((yj - yi) || 1e-9) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }

  function hitTestZone(px, py, zone) {
    const geom = parseZoneGeometry(zone);
    if (geom.shape === 'rect') {
      return px >= geom.x && px <= geom.x + geom.w && py >= geom.y && py <= geom.y + geom.h;
    }
    if (geom.shape === 'polygon') {
      return pointInPolygon(px, py, geom.points);
    }
    return Math.hypot(px - geom.cx, py - geom.cy) <= geom.r;
  }

  function getCanonicalDragItems(card) {
    return (Array.isArray(card?.dragItems) ? card.dragItems : []).map((it, idx) => ({
      id: String(it?.id || `item_${idx + 1}`),
      text: String(it?.text ?? it?.label ?? `Item ${idx + 1}`).trim(),
      group: Number(it?.group || 1),
      infinite: Boolean(it?.infinite),
      image: it?.image || '',
    }));
  }

  function getCanonicalImageZones(card) {
    return (Array.isArray(card?.dropzones) ? card.dropzones : []).map((z, idx) => ({
      id: String(z?.id || `zone_${idx + 1}`),
      label: String(z?.label || `Zone ${idx + 1}`).trim(),
      x: Number.isFinite(Number(z?.x)) ? Number(z.x) : 50,
      y: Number.isFinite(Number(z?.y)) ? Number(z.y) : 50,
      group: Number(z?.group || 1),
      correctItemId: String(z?.correctItemId ?? '').trim(),
    }));
  }

  function getCanonicalMarkers(card) {
    return (Array.isArray(card?.markers) ? card.markers : []).map((m, idx) => ({
      id: String(m?.id || `marker_${idx + 1}`),
      label: String(m?.label ?? `Marker ${idx + 1}`).trim(),
      count: Number.isFinite(Number(m?.count)) ? Number(m.count) : 0,
    }));
  }

  function getCanonicalMarkerZones(card) {
    return (Array.isArray(card?.dropzones) ? card.dropzones : []).map((z, idx) => ({
      id: String(z?.id || `zone_${idx + 1}`),
      label: String(z?.label || `Zone ${idx + 1}`).trim(),
      x: Number.isFinite(Number(z?.x)) ? Number(z.x) : 50,
      y: Number.isFinite(Number(z?.y)) ? Number(z.y) : 50,
      markerId: String(z?.markerId ?? '').trim(),
      shape: z?.shape || 'circle',
      coords: String(z?.coords || ''),
    }));
  }

  // ------------------------------------------------------------------ marking one answer

  const isMap = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
  const textOf = (v) => String(v ?? '').trim();

  function getOptions(card) {
    const options = Array.isArray(card?.options) ? card.options : [];
    return card?.type === 'truefalse' && !options.length ? ['True', 'False'] : options;
  }

  /** Indexes of the right options. A card without correctIndices names them in its answer text. */
  function getCorrectOptions(card) {
    if (card?.correctIndices?.length) return new Set(card.correctIndices);
    let answer = textOf(card?.answerText).toLowerCase();
    const options = getOptions(card).map((o, index) => ({ index, text: textOf(o).toLowerCase() })).filter((o) => o.text);
    const same = options.filter((o) => o.text === answer);
    if (same.length) return new Set(same.map((o) => o.index));
    // Longest first, each taken out of the answer once found, so "10" is not also "1".
    const isWord = (c) => Boolean(c) && /[\p{L}\p{N}]/u.test(c);
    const named = [];
    for (const { index, text } of options.sort((a, b) => b.text.length - a.text.length)) {
      for (let at = answer.indexOf(text); at >= 0; at = answer.indexOf(text, at + 1)) {
        if ((isWord(text[0]) && isWord(answer[at - 1])) || (isWord(text.at(-1)) && isWord(answer[at + text.length]))) continue;
        answer = `${answer.slice(0, at)}\n${answer.slice(at + text.length)}`;
        named.push(index);
        break;
      }
    }
    return new Set(named.sort((a, b) => a - b));
  }

  function getAcceptedAnswers(card) {
    const accepted = (card?.acceptedAnswers || []).filter(Boolean);
    return accepted.length ? accepted : [card?.answerText].filter(Boolean);
  }

  /** The card's own number, or NaN: a card whose answer is not known yet keeps null, which is not 0. */
  function getSetNumber(card) {
    return textOf(card?.numericAnswer) ? Number(card.numericAnswer) : NaN;
  }

  function getExpectedNumber(card) {
    const set = getSetNumber(card);
    return Number.isFinite(set) ? set : numberFromText(card?.answerText);
  }

  /** The blanks of a cloze, gap select or drag-the-words card that have an answer: [{ index, matches(typed) }]. */
  function getBlanks(card) {
    const list = (card.type === 'cloze' ? card.blanks : card.gaps) || [];
    return list.map((b, i) => ({ blank: b, index: Number(b.index ?? i + 1) })).filter(({ blank }) => blank.answer).map(({ blank, index }) => ({
      index,
      matches(typed) {
        if (card.type !== 'cloze') return textOf(typed) === blank.answer;
        if (blank.kind === 'numerical') return checkNumericInput(typed, numberFromText(blank.answer), blank.tolerance ?? 0.01).ok;
        return checkTextMatch(typed, blank.acceptedAnswers?.length ? blank.acceptedAnswers : [blank.answer], Boolean(blank.caseSensitive));
      },
    }));
  }

  /**
   * Which steps of an ordering card are right: [boolean], one per place, or one per neighbouring pair when the card
   * counts "Relative order" (a step moved out of place then costs only the pairs it broke).
   */
  function markOrder(card, order) {
    const target = Array.isArray(card?.items) ? card.items : [];
    if (card?.gradingMode !== 'relative' || target.length < 2) return target.map((item, i) => order[i] === item);
    const pair = (a, b) => JSON.stringify([a, b]);
    const pairs = new Set(target.slice(1).map((item, i) => pair(target[i], item)));
    return target.slice(1).map((_, i) => pairs.has(pair(order[i], order[i + 1])));
  }

  /** The accepted answer a typed word misses by one letter (added, left out, changed or swapped), or ''. */
  function findNearMiss(typed, accepted, caseSensitive = false) {
    const fold = (s) => (caseSensitive ? textOf(s) : textOf(s).toLowerCase());
    const word = fold(typed);
    const isWord = (s) => s.length >= 5 && /^[\p{L}\p{M}' -]+$/u.test(s); // never H2O and H2S, or 1914 and 1915
    if (!isWord(word)) return '';
    return (accepted || []).map(String).find((answer) => {
      const right = fold(answer);
      if (!isWord(right) || right === word || Math.abs(right.length - word.length) > 1) return false;
      let from = 0;
      while (from < word.length && word[from] === right[from]) from += 1;
      const rest = (s, skip) => s.slice(from + skip);
      if (rest(word, 1) === rest(right, 1) || rest(word, 1) === rest(right, 0) || rest(word, 0) === rest(right, 1)) return true;
      return word[from] === right[from + 1] && word[from + 1] === right[from] && rest(word, 2) === rest(right, 2);
    }) || '';
  }

  /** Right digits, wrong power of ten: 4.5 for 4500, usually a unit slip. */
  function isScaleSlip(value, expected) {
    if (!Number.isFinite(value) || !value || !expected || Math.sign(value) !== Math.sign(expected)) return false;
    const power = Math.round(Math.log10(value / expected));
    return power !== 0 && Math.abs(power) <= 12 && Math.abs(value / 10 ** power - expected) <= Math.abs(expected) * 0.005;
  }

  /** 'auto' when PolyKit can mark the card, 'self' when only the person can, 'addon' for an addon's question type. */
  function getMarking(card) {
    const type = card?.type;
    if (String(type || '').includes(':')) return 'addon';
    const marked = {
      mcq: () => getCorrectOptions(card).size > 0,
      truefalse: () => getCorrectOptions(card).size > 0,
      shortanswer: () => getAcceptedAnswers(card).length > 0,
      numerical: () => Number.isFinite(getExpectedNumber(card)),
      calculated: () => Boolean(card.formula) || Number.isFinite(getSetNumber(card)),
      match: () => (card.pairs || []).some((p) => p.match),
      cloze: () => getBlanks(card).length > 0,
      gapselect: () => getBlanks(card).length > 0,
      ddwtos: () => getBlanks(card).length > 0,
      ordering: () => card.answerKnown !== false && (card.items || []).length > 0,
      ddimageortext: () => getCanonicalImageZones(card).some((z) => z.correctItemId),
      ddmarker: () => getCanonicalMarkerZones(card).length > 0,
    }[type];
    return marked?.() ? 'auto' : 'self';
  }

  const share = (right, total, wrong = 0) => ({ parts: { right, wrong, total }, score: total ? Math.max(0, right - wrong) / total : 0, correct: total > 0 && right === total && !wrong });
  const whole = (ok) => share(ok ? 1 : 0, 1);

  const MARKERS = {
    choice(card, answer) {
      const correct = getCorrectOptions(card);
      const right = answer.filter((i) => correct.has(i)).length;
      return share(right, correct.size, answer.length - right);
    },
    shortanswer(card, answer) {
      const accepted = getAcceptedAnswers(card);
      const ok = checkTextMatch(answer, accepted, Boolean(card.caseSensitive));
      const near = ok ? '' : findNearMiss(answer, accepted, Boolean(card.caseSensitive));
      return { ...whole(ok), ...(near ? { near } : {}) };
    },
    number(expected, tolerance, unit, answer) {
      const res = checkNumericInput(answer, expected, tolerance, unit);
      return { ...whole(res.ok), ...(!res.ok && isScaleSlip(res.parsed, Number(expected)) ? { tag: 'scale' } : {}) };
    },
    match(card, answer) {
      const pairs = (card.pairs || []).map((p, i) => ({ p, i })).filter(({ p }) => p.match);
      return share(pairs.filter(({ p, i }) => answer[i] === p.match).length, pairs.length);
    },
    blanks(card, answer) {
      const blanks = getBlanks(card);
      return share(blanks.filter((b) => b.matches(answer[b.index])).length, blanks.length);
    },
    ordering(card, answer) {
      const marks = markOrder(card, answer);
      return { ...share(marks.filter(Boolean).length, marks.length), tag: 'order' };
    },
    ddimageortext(card, answer) {
      const zones = getCanonicalImageZones(card).filter((z) => z.correctItemId);
      return share(zones.filter((z) => answer[z.id] === z.correctItemId).length, zones.length);
    },
    ddmarker(card, answer) {
      const zones = getCanonicalMarkerZones(card);
      return share(zones.filter((z) => answer.some((p) => (!z.markerId || z.markerId === p.markerId) && hitTestZone(p.x, p.y, z))).length, zones.length);
    },
  };

  /**
   * Marks an answer, in the shape Exam Mode keeps it: option indexes, text, a map of blanks, rows or zones, the list
   * of steps, or the pins. `calc` is the numbers drawn for a calculated card.
   * → { marking, answered, score: 0 to 1 | null, correct, parts: { right, wrong, total } | null, tag, near? }.
   * tag says what went wrong: '' when right, skipped, missed, partly, order (right steps, wrong order), scale (off by
   * a power of ten). `near` is the accepted answer a typed one misses by a letter; whether that counts is the person's call.
   */
  function scoreAnswer(card, answer, { calc = null } = {}) {
    const answered = Array.isArray(answer) ? answer.length > 0 : isMap(answer) ? Object.values(answer).some((v) => textOf(v)) : Boolean(textOf(answer));
    const noResult = card?.type === 'calculated' && !Number.isFinite(calc?.expected); // a formula that gives no number
    if (getMarking(card) !== 'auto' || noResult) return { marking: 'self', answered, score: null, correct: null, parts: null, tag: '' };
    const mark = {
      mcq: () => MARKERS.choice(card, answer),
      truefalse: () => MARKERS.choice(card, answer),
      numerical: () => MARKERS.number(getExpectedNumber(card), card.tolerance ?? 0.01, card.unit, answer),
      calculated: () => MARKERS.number(calc?.expected, calc?.tolerance, calc?.unit, answer),
      cloze: () => MARKERS.blanks(card, answer),
      gapselect: () => MARKERS.blanks(card, answer),
      ddwtos: () => MARKERS.blanks(card, answer),
    }[card.type] || (() => MARKERS[card.type](card, answer));
    const res = answered ? mark() : { parts: null, score: 0, correct: false, tag: 'skipped' };
    const tag = res.correct ? '' : res.tag || (res.score > 0 ? 'partly' : 'missed');
    return { marking: 'auto', answered, ...res, tag };
  }

  /** The points of a model answer written as a list (dashes, bullets or numbers), for ticking off; [] when it is not one. */
  function getAnswerPoints(card) {
    const points = String(card?.answerText || '').split('\n').map((line) => /^\s*(?:[-*•–]|\d{1,2}[.)])\s+(\S.*)$/.exec(line)?.[1].trim()).filter(Boolean);
    return points.length >= 2 && points.length <= 20 ? points : [];
  }

  const api = {
    evaluateFormula,
    readNumber,
    numberFromText,
    roundAnswer,
    checkNumericInput,
    checkTextMatch,
    parseZoneGeometry,
    hitTestZone,
    getCanonicalDragItems,
    getCanonicalImageZones,
    getCanonicalMarkers,
    getCanonicalMarkerZones,
    getOptions,
    getCorrectOptions,
    getAcceptedAnswers,
    getSetNumber,
    getExpectedNumber,
    markOrder,
    findNearMiss,
    getMarking,
    scoreAnswer,
    getAnswerPoints,
  };
  global.PolyKitAnswerCheck = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

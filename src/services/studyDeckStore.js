const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { fsrs, createEmptyCard, generatorParameters, Rating, State } = require('ts-fsrs');
const { getUserDataDir } = require('./configStore');
const { writeJsonAtomic, readJsonStrict } = require('./storage/atomicJson');
const { withLock } = require('./storage/revisionedFile');
const { ConflictError } = require('./storage/revisionedFile');
const { createChangeJournal } = require('./content/journal');
const { cleanExt } = require('./content/ext');
const { mediaIdsIn, renameMediaIds, addonCardData } = require('./study/portableMedia');
const { keptLogs } = require('./study/reviewLogs');
const deckTrash = require('./study/deckTrash');
const { VALID_TYPES, normalizeQuestionType, isAddonQuestionType } = require('./study/questionTypes');
const { cardFingerprint, mergeIntoExistingCard } = require('./study/questionTypes/dedup');
const { percentZones } = require('./study/pixelZones');
const { cardWeight, examMarks } = require('../shared/questionTypes');
const { numberFromText } = require('../shared/answerCheck');
const { ContentAddressedMedia, MEDIA_ID_RE } = require('./contentAddressedMedia');

const VALID_DECK_PRIORITIES = new Set(['exam', 'studying', 'maintaining', 'paused']);
const PRIORITY_ORDER = { exam: 0, studying: 1, maintaining: 2, paused: 3 };
const MAX_EXAM_HISTORY_PER_DECK = 3;

function normalizeExamAttempt(raw, deckId = '', deckTitle = '') {
  const src = raw && typeof raw === 'object' ? raw : {};
  const submittedAt = src.submittedAt ? String(src.submittedAt) : new Date().toISOString();
  const elapsedSec = Math.max(0, Math.round(Number(src.elapsedSec || 0)));
  const items = Array.isArray(src.items)
    ? src.items.map((it, idx) => {
        const snap = it?.cardSnapshot && typeof it.cardSnapshot === 'object' ? { ...it.cardSnapshot } : null;
        if (snap && '_calcInstance' in snap) delete snap._calcInstance;
        const calcInst =
          it?.calcInstance && typeof it.calcInstance === 'object'
            ? {
                vars: it.calcInstance.vars && typeof it.calcInstance.vars === 'object' ? { ...it.calcInstance.vars } : {},
                renderedPrompt: String(it.calcInstance.renderedPrompt || ''),
                expected: Number.isFinite(it.calcInstance.expected) ? it.calcInstance.expected : null,
                tolerance: Number.isFinite(Number(it.calcInstance.tolerance)) ? Math.abs(Number(it.calcInstance.tolerance)) : 0.01,
                unit: String(it.calcInstance.unit || ''),
                formula: String(it.calcInstance.formula || ''),
              }
            : null;
        return {
          cardId: String(it?.cardId || snap?.id || ''),
          origIdx: Number.isFinite(Number(it?.origIdx)) ? Number(it.origIdx) : idx,
          cardSnapshot: snap,
          userAns: it?.userAns !== undefined ? JSON.parse(JSON.stringify(it.userAns)) : null,
          selfGrade: it?.selfGrade === true ? true : it?.selfGrade === false ? false : null,
          calcInstance: calcInst,
          kind: ['correct', 'wrong', 'self', 'ungraded'].includes(it?.kind) ? it.kind : 'ungraded',
          userText: String(it?.userText || ''),
          correctText: String(it?.correctText || ''),
          weight: cardWeight(it?.weight !== undefined ? it : it?.cardSnapshot),
        };
      })
    : [];

  const totalQuestions = Math.max(items.length, Number(src.totalQuestions || 0));
  const correctCount = items.length
    ? items.filter((x) => x.kind === 'correct').length
    : Math.max(0, Number(src.correctCount || 0));
  const wrongCount = items.length
    ? items.filter((x) => x.kind === 'wrong').length
    : Math.max(0, Number(src.wrongCount || 0));
  const selfCount = items.length
    ? items.filter((x) => x.kind === 'self' || x.kind === 'ungraded').length
    : Math.max(0, Number(src.selfCount || 0));
  const gradedTotal = items.length
    ? correctCount + wrongCount
    : Math.max(0, Number(src.gradedTotal ?? correctCount + wrongCount));
  const marks = examMarks(items);
  const scorePct = marks.total > 0 ? marks.percent : Math.max(0, Math.min(100, Number(src.scorePct || 0)));
  const flaggedIds = Array.isArray(src.flaggedIds) ? src.flaggedIds.map((x) => String(x)) : [];

  return {
    id: String(src.id || makeId('exam')),
    deckId: String(src.deckId || deckId || ''),
    deckTitle: String(src.deckTitle || deckTitle || ''),
    submittedAt,
    elapsedSec,
    totalQuestions,
    correctCount,
    wrongCount,
    selfCount,
    gradedTotal,
    earnedMarks: marks.earned,
    totalMarks: marks.total,
    scorePct,
    flaggedIds,
    items,
  };
}

function normalizeDeckPriority(raw) {
  const s = String(raw || 'studying').trim().toLowerCase();
  if (s === 'currently studying' || s === 'currently_studying' || s === 'active' || s === 'normal') return 'studying';
  return VALID_DECK_PRIORITIES.has(s) ? s : 'studying';
}
const FSRS_GRADES = [Rating.Again, Rating.Hard, Rating.Good, Rating.Easy];
const FSRS_LABELS = {
  [Rating.Again]: 'Again',
  [Rating.Hard]: 'Hard',
  [Rating.Good]: 'Good',
  [Rating.Easy]: 'Easy',
};

function makeId(prefix = 'id') {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

function evaluateCalculatedFormula(formula, varMap = {}) {
  const exprStr = String(formula || '').trim();
  if (!exprStr) return NaN;
  const normalizedVars = {};
  for (const [k, v] of Object.entries(varMap || {})) {
    const cleanKey = String(k || '').replace(/^\{|\}$/g, '').trim().toLowerCase();
    if (cleanKey && Number.isFinite(Number(v))) normalizedVars[cleanKey] = Number(v);
  }
  // Replace Moodle {var} placeholders cleanly with identifiers
  const prepared = exprStr.replace(/\{([a-zA-Z_][a-zA-Z0-9_]*)\}/g, (_, name) => name);
  const tokens = [];
  let i = 0;
  while (i < prepared.length) {
    const ch = prepared[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      const m = prepared.slice(i).match(/^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/);
      if (!m) return NaN;
      tokens.push({ type: 'num', val: Number(m[0]) });
      i += m[0].length;
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      const m = prepared.slice(i).match(/^[a-zA-Z_][a-zA-Z0-9_]*/);
      tokens.push({ type: 'id', val: m[0].toLowerCase() });
      i += m[0].length;
      continue;
    }
    if ('+-*/^(),'.includes(ch)) {
      tokens.push({ type: ch, val: ch });
      i += 1;
      continue;
    }
    return NaN;
  }

  let pos = 0;
  const peek = () => tokens[pos] || null;
  const consume = () => tokens[pos++] || null;
  const FNS = {
    abs: (x) => Math.abs(x),
    round: (x, d = 0) => {
      const fac = Math.pow(10, Math.round(d));
      return Math.round(x * fac) / fac;
    },
    floor: (x) => Math.floor(x),
    ceil: (x) => Math.ceil(x),
    sqrt: (x) => Math.sqrt(x),
    pow: (a, b) => Math.pow(a, b),
    min: (...xs) => Math.min(...xs),
    max: (...xs) => Math.max(...xs),
    sin: (x) => Math.sin(x),
    cos: (x) => Math.cos(x),
    tan: (x) => Math.tan(x),
    log: (x) => Math.log(x),
  };

  function parseExpr() {
    let val = parseTerm();
    while (peek() && (peek().type === '+' || peek().type === '-')) {
      const op = consume().type;
      const rhs = parseTerm();
      val = op === '+' ? val + rhs : val - rhs;
    }
    return val;
  }

  function parseTerm() {
    let val = parsePower();
    while (peek() && (peek().type === '*' || peek().type === '/')) {
      const op = consume().type;
      const rhs = parsePower();
      val = op === '*' ? val * rhs : rhs === 0 ? NaN : val / rhs;
    }
    return val;
  }

  function parsePower() {
    const base = parseUnary();
    if (peek() && peek().type === '^') {
      consume();
      const exp = parsePower();
      return Math.pow(base, exp);
    }
    return base;
  }

  function parseUnary() {
    if (peek() && (peek().type === '+' || peek().type === '-')) {
      const op = consume().type;
      const v = parseUnary();
      return op === '-' ? -v : v;
    }
    return parsePrimary();
  }

  function parsePrimary() {
    const t = peek();
    if (!t) return NaN;
    if (t.type === 'num') {
      consume();
      return t.val;
    }
    if (t.type === '(') {
      consume();
      const v = parseExpr();
      if (!peek() || peek().type !== ')') return NaN;
      consume();
      return v;
    }
    if (t.type === 'id') {
      consume();
      if (peek() && peek().type === '(') {
        consume();
        const args = [];
        if (peek() && peek().type !== ')') {
          args.push(parseExpr());
          while (peek() && peek().type === ',') {
            consume();
            args.push(parseExpr());
          }
        }
        if (!peek() || peek().type !== ')') return NaN;
        consume();
        const fn = FNS[t.val];
        return fn ? fn(...args) : NaN;
      }
      if (t.val === 'pi') return Math.PI;
      if (t.val === 'e') return Math.E;
      if (Object.prototype.hasOwnProperty.call(normalizedVars, t.val)) return normalizedVars[t.val];
      return NaN;
    }
    return NaN;
  }

  const out = parseExpr();
  return pos === tokens.length && Number.isFinite(out) ? out : NaN;
}

function normalizeTags(rawTags) {
  if (!Array.isArray(rawTags) && typeof rawTags !== 'string') return [];
  const arr = Array.isArray(rawTags) ? rawTags : String(rawTags).split(',');
  const seen = new Set();
  const out = [];
  for (const t of arr) {
    const clean = String(t || '').trim().replace(/^#+/, '').toLowerCase();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

function parseDateSafe(val, fallback = null) {
  if (!val) return fallback;
  if (val instanceof Date) return Number.isFinite(val.getTime()) ? val : fallback;
  const d = new Date(val);
  return Number.isFinite(d.getTime()) ? d : fallback;
}

function toFsrsCard(rawFsrs = null, now = new Date()) {
  if (!rawFsrs || typeof rawFsrs !== 'object') {
    return createEmptyCard(now);
  }
  const empty = createEmptyCard(now);
  const due = parseDateSafe(rawFsrs.due, empty.due);
  const lastReview = parseDateSafe(rawFsrs.last_review, undefined);
  return {
    due,
    stability: Number.isFinite(Number(rawFsrs.stability)) ? Number(rawFsrs.stability) : 0,
    difficulty: Number.isFinite(Number(rawFsrs.difficulty)) ? Number(rawFsrs.difficulty) : 0,
    elapsed_days: Number.isFinite(Number(rawFsrs.elapsed_days)) ? Number(rawFsrs.elapsed_days) : 0,
    scheduled_days: Number.isFinite(Number(rawFsrs.scheduled_days)) ? Number(rawFsrs.scheduled_days) : 0,
    learning_steps: Number.isFinite(Number(rawFsrs.learning_steps)) ? Number(rawFsrs.learning_steps) : 0,
    reps: Number.isFinite(Number(rawFsrs.reps)) ? Number(rawFsrs.reps) : 0,
    lapses: Number.isFinite(Number(rawFsrs.lapses)) ? Number(rawFsrs.lapses) : 0,
    state: Number.isFinite(Number(rawFsrs.state)) ? Number(rawFsrs.state) : State.New,
    last_review: lastReview,
  };
}

function serializeFsrsCard(cardObj, fallbackNow = new Date()) {
  const c = cardObj && typeof cardObj === 'object' ? cardObj : createEmptyCard(fallbackNow);
  const dueDate = parseDateSafe(c.due, fallbackNow);
  const lastRev = parseDateSafe(c.last_review, null);
  return {
    due: dueDate.toISOString(),
    stability: Number(c.stability || 0),
    difficulty: Number(c.difficulty || 0),
    elapsed_days: Number(c.elapsed_days || 0),
    scheduled_days: Number(c.scheduled_days || 0),
    learning_steps: Number(c.learning_steps || 0),
    reps: Number(c.reps || 0),
    lapses: Number(c.lapses || 0),
    state: Number.isFinite(Number(c.state)) ? Number(c.state) : State.New,
    last_review: lastRev ? lastRev.toISOString() : null,
  };
}

function formatIntervalLabel(dueDate, nowDate = new Date()) {
  const diffMs = Math.max(0, dueDate.getTime() - nowDate.getTime());
  const mins = Math.round(diffMs / 60000);
  if (mins < 1) return '<1m';
  if (mins < 60) return `${mins}m`;
  const hrs = diffMs / 3600000;
  if (hrs < 24) return `${Math.round(hrs)}h`;
  const days = diffMs / 86400000;
  if (days < 30) return `${Math.max(1, Math.round(days))}d`;
  if (days < 365) return `${(days / 30).toFixed(1).replace(/\.0$/, '')}mo`;
  return `${(days / 365).toFixed(1).replace(/\.0$/, '')}y`;
}

function localDayKey(dateObj = new Date()) {
  const d = parseDateSafe(dateObj, new Date());
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function normalizeCard(raw = {}) {
  const type = normalizeQuestionType(raw.type);
  const template = String(raw.template ?? '').trim();
  const templateHtml = String(raw.templateHtml ?? raw.template_html ?? '').trim();
  const rawPrompt = String(raw.prompt ?? raw.front ?? raw.question ?? '').trim();
  const prompt = rawPrompt || (template ? template.replace(/\{\{(\d+)\}\}/g, '[___]') : '');
  const promptHtml = String(raw.promptHtml ?? raw.prompt_html ?? '').trim();
  let answerText = String(raw.answer_text ?? raw.answerText ?? raw.back ?? raw.answer ?? '').trim();
  const explanation = String(raw.explanation || '').trim();
  const rawOptions = Array.isArray(raw.options) ? raw.options.map((o) => String(o ?? '').trim()) : [];
  let options = rawOptions.filter(Boolean);
  if (type === 'truefalse' && !options.length) {
    options = ['True', 'False'];
  }
  const correctIndices = Array.isArray(raw.correct_indices ?? raw.correctIndices)
    ? (raw.correct_indices ?? raw.correctIndices)
        .map((i) => Number(i))
        .filter((n) => Number.isInteger(n) && (rawOptions.length ? rawOptions[n] : options[n]))
        .map((n) => n - rawOptions.slice(0, n).filter((o) => !o).length) // empty options are left out, so the ones after them move up
    : [];
  if (type === 'truefalse' && !correctIndices.length && answerText) {
    const tfLow = answerText.trim().toLowerCase();
    const tfIdx = options.findIndex((o) => String(o).trim().toLowerCase() === tfLow);
    if (tfIdx >= 0) correctIndices.push(tfIdx);
  }
  const pairs = Array.isArray(raw.pairs)
    ? raw.pairs
        .map((p) => ({
          prompt: String(p?.prompt || p?.left || '').trim(),
          match: String(p?.match || p?.right || '').trim(),
        }))
        .filter((p) => p.prompt || p.match)
    : [];
  const acceptedAnswers = Array.isArray(raw.accepted_answers ?? raw.acceptedAnswers)
    ? (raw.accepted_answers ?? raw.acceptedAnswers).map((s) => String(s || '').trim()).filter(Boolean)
    : answerText && (type === 'shortanswer' || type === 'truefalse')
      ? [answerText]
      : [];

  const promptImageRaw = raw.promptImage ?? raw.prompt_image ?? raw.promptImageUrl ?? '';
  const promptImage = typeof promptImageRaw === 'string' ? promptImageRaw.trim() : '';
  const promptImageAlt = String(raw.prompt_image_alt ?? raw.promptImageAlt ?? '').trim();
  const answerImage = String(raw.answerImage ?? raw.answer_image ?? '').trim();
  const answerImageAlt = String(raw.answerImageAlt ?? raw.answer_image_alt ?? '').trim();

  const numericRaw = raw.numeric_answer ?? raw.numericAnswer;
  const parsedNumeric =
    numericRaw !== undefined && numericRaw !== null && String(numericRaw).trim() !== '' && Number.isFinite(Number(numericRaw))
      ? Number(numericRaw)
      : (type === 'numerical' || type === 'calculated') && Number.isFinite(numberFromText(answerText))
        ? numberFromText(answerText)
        : null;
  const tolRaw = Number(raw.tolerance ?? 0);
  const tolerance = Number.isFinite(tolRaw) && tolRaw >= 0 ? tolRaw : 0;
  const unit = String(raw.unit || '').trim();

  const formula = String(raw.formula || '').trim();
  const variables = Array.isArray(raw.variables)
    ? raw.variables
        .map((v) => ({
          name: String(v?.name || '').replace(/^\{|\}$/g, '').trim(),
          min: Number.isFinite(Number(v?.min)) ? Number(v.min) : 1,
          max: Number.isFinite(Number(v?.max)) ? Number(v.max) : 10,
          decimals: Number.isFinite(Number(v?.decimals)) ? Math.max(0, Math.min(6, Math.round(Number(v.decimals)))) : 0,
        }))
        .filter((v) => v.name)
    : [];

  const blanks = Array.isArray(raw.blanks)
    ? raw.blanks.map((b, idx) => {
        const bKindRaw = String(b?.kind || 'shortanswer').trim().toLowerCase();
        const bKind = ['mcq', 'numerical', 'shortanswer'].includes(bKindRaw) ? bKindRaw : 'shortanswer';
        const bOpts = Array.isArray(b?.options) ? b.options.map((o) => String(o || '').trim()).filter(Boolean) : [];
        const bAcc = Array.isArray(b?.accepted_answers ?? b?.acceptedAnswers)
          ? (b.accepted_answers ?? b.acceptedAnswers).map((s) => String(s || '').trim()).filter(Boolean)
          : [];
        const bAns = String(b?.answer ?? bAcc[0] ?? '').trim();
        if (bAns && !bAcc.length && bKind === 'shortanswer') bAcc.push(bAns);
        return {
          index: Number.isFinite(Number(b?.index)) ? Number(b.index) : idx + 1,
          kind: bKind,
          options: bOpts,
          answer: bAns,
          acceptedAnswers: bAcc,
          tolerance: Number.isFinite(Number(b?.tolerance)) && Number(b.tolerance) >= 0 ? Number(b.tolerance) : 0,
        };
      })
    : [];

  const gaps = Array.isArray(raw.gaps)
    ? raw.gaps.map((g, idx) => ({
        index: Number.isFinite(Number(g?.index)) ? Number(g.index) : idx + 1,
        group: Number.isFinite(Number(g?.group)) && Number(g.group) > 0 ? Number(g.group) : 1,
        answer: String(g?.answer ?? '').trim(),
      }))
    : [];

  const choices = Array.isArray(raw.choices)
    ? raw.choices
        .map((c) =>
          typeof c === 'string'
            ? { text: c.trim(), group: 1, infinite: false }
            : {
                text: String(c?.text ?? '').trim(),
                group: Number.isFinite(Number(c?.group)) && Number(c.group) > 0 ? Number(c.group) : 1,
                infinite: Boolean(c?.infinite),
              }
        )
        .filter((c) => c.text)
    : [];

  const items = Array.isArray(raw.items)
    ? raw.items.map((x) => String(x || '').trim()).filter(Boolean)
    : [];
  const gradingMode = String(raw.grading_mode ?? raw.gradingMode ?? 'absolute').toLowerCase() === 'relative' ? 'relative' : 'absolute';

  const bgRaw = raw.backgroundImage ?? raw.background_image ?? raw.backgroundImageUrl ?? '';
  const backgroundImage = typeof bgRaw === 'string' ? bgRaw.trim() : '';
  const backgroundWidth = Number.isFinite(Number(raw.background_width ?? raw.backgroundWidth))
    ? Number(raw.background_width ?? raw.backgroundWidth)
    : null;
  const backgroundHeight = Number.isFinite(Number(raw.background_height ?? raw.backgroundHeight))
    ? Number(raw.background_height ?? raw.backgroundHeight)
    : null;

  const dragItems = Array.isArray(raw.dragItems ?? raw.drag_items)
    ? (raw.dragItems ?? raw.drag_items).map((it, idx) => ({
        id: String(it?.id || `item_${idx + 1}`),
        text: String(it?.text ?? '').trim(),
        image: typeof it?.image === 'string' ? it.image.trim() : (typeof it?.imageUrl === 'string' ? it.imageUrl.trim() : ''),
        group: Number.isFinite(Number(it?.group)) && Number(it.group) > 0 ? Number(it.group) : 1,
        infinite: Boolean(it?.infinite),
      }))
    : [];

  const markers = Array.isArray(raw.markers)
    ? raw.markers.map((m, idx) => ({
        id: String(m?.id || `marker_${idx + 1}`),
        label: String(m?.label ?? '').trim(),
        count: Number.isFinite(Number(m?.count)) ? Math.max(0, Math.round(Number(m.count))) : 1,
      }))
    : [];

  const dropzones = Array.isArray(raw.dropzones)
    ? raw.dropzones.map((z, idx) => ({
        id: String(z?.id || `zone_${idx + 1}`),
        label: String(z?.label ?? '').trim(),
        x: Number.isFinite(Number(z?.x)) ? Number(z.x) : 50,
        y: Number.isFinite(Number(z?.y)) ? Number(z.y) : 50,
        group: Number.isFinite(Number(z?.group)) && Number(z.group) > 0 ? Number(z.group) : 1,
        correctItemId: String(z?.correct_item_id ?? z?.correctItemId ?? '').trim(),
        markerId: String(z?.marker_id ?? z?.markerId ?? '').trim(),
        shape: ['circle', 'rect', 'rectangle', 'polygon'].includes(String(z?.shape || '').toLowerCase())
          ? String(z.shape).toLowerCase() === 'rectangle'
            ? 'rect'
            : String(z.shape).toLowerCase()
          : 'circle',
        coords: String(z?.coords ?? '').trim(),
      }))
    : [];

  if (!answerText) {
    if ((type === 'mcq' || type === 'truefalse') && correctIndices.length) {
      answerText = correctIndices.map((i) => options[i]).filter(Boolean).join(', ');
    } else if ((type === 'numerical' || type === 'calculated') && parsedNumeric !== null) {
      answerText = `${parsedNumeric}${unit ? ` ${unit}` : ''}`;
    } else if (type === 'cloze' && blanks.some((b) => b.answer)) {
      answerText = blanks.map((b) => `[${b.index}] ${b.answer}`).join(' · ');
    } else if ((type === 'gapselect' || type === 'ddwtos') && gaps.some((g) => g.answer)) {
      answerText = gaps.map((g) => `[${g.index}] ${g.answer}`).join(' · ');
    } else if (type === 'ordering' && items.length && raw.answer_known !== false && raw.answerKnown !== false) {
      answerText = items.map((it, i) => `${i + 1}. ${it}`).join('\n');
    } else if (type === 'ddimageortext' && dropzones.some((z) => z.correctItemId)) {
      const byId = new Map(dragItems.map((d) => [d.id, d.text || d.id]));
      answerText = dropzones
        .filter((z) => z.correctItemId)
        .map((z, i) => `Zone ${i + 1}${z.label ? ` (${z.label})` : ''} → ${byId.get(z.correctItemId) || z.correctItemId}`)
        .join('\n');
    } else if (type === 'ddmarker' && dropzones.some((z) => z.markerId)) {
      const byId = new Map(markers.map((m) => [m.id, m.label || m.id]));
      answerText = dropzones
        .filter((z) => z.markerId)
        .map((z, i) => `${byId.get(z.markerId) || z.markerId} → Zone ${i + 1}${z.label ? ` (${z.label})` : ''}`)
        .join('\n');
    }
  }

  return {
    id: String(raw.id || makeId('card')),
    type,
    prompt,
    ...(promptHtml ? { promptHtml } : {}),
    ...(promptImage ? { promptImage } : {}),
    ...(promptImageAlt ? { promptImageAlt } : {}),
    ...(answerImage ? { answerImage } : {}),
    ...(answerImageAlt ? { answerImageAlt } : {}),
    answerText,
    explanation,
    ...(cardWeight(raw) !== 1 ? { weight: cardWeight(raw) } : {}),
    options,
    correctIndices,
    ...(type === 'mcq' ? { multiSelect: Boolean(raw.multi_select ?? raw.multiSelect ?? correctIndices.length > 1) } : {}),
    ...(type === 'shortanswer' ? { caseSensitive: Boolean(raw.case_sensitive ?? raw.caseSensitive) } : {}),
    pairs,
    acceptedAnswers,
    ...(parsedNumeric !== null || type === 'numerical' || type === 'calculated'
      ? { numericAnswer: parsedNumeric, tolerance, unit }
      : {}),
    ...(type === 'calculated' ? { formula, variables } : {}),
    ...(template ? { template } : {}),
    ...(templateHtml ? { templateHtml } : {}),
    ...(blanks.length || type === 'cloze' ? { blanks } : {}),
    ...(gaps.length || type === 'gapselect' || type === 'ddwtos' ? { gaps, choices } : {}),
    ...(items.length || type === 'ordering'
      ? { items, gradingMode, ...(raw.answer_known === false || raw.answerKnown === false ? { answerKnown: false } : {}) }
      : {}),
    ...(backgroundImage ? { backgroundImage } : {}),
    ...(backgroundWidth ? { backgroundWidth } : {}),
    ...(backgroundHeight ? { backgroundHeight } : {}),
    ...(dragItems.length || type === 'ddimageortext' ? { dragItems } : {}),
    ...(markers.length || type === 'ddmarker' ? { markers } : {}),
    ...(dropzones.length || type === 'ddimageortext' || type === 'ddmarker' ? { dropzones } : {}),
    ...(isAddonQuestionType(type) ? { data: addonCardData(raw.data) } : {}),
    source: raw.source && typeof raw.source === 'object' ? { ...raw.source } : { kind: 'manual' },
    ...(cleanExt(raw.ext) ? { ext: cleanExt(raw.ext) } : {}),
    stats: {
      reviews: Number(raw.stats?.reviews || 0),
      easyCount: Number(raw.stats?.easyCount || 0),
      lastReviewedAt: raw.stats?.lastReviewedAt || null,
    },
    fsrs: raw.fsrs ? serializeFsrsCard(toFsrsCard(raw.fsrs)) : serializeFsrsCard(createEmptyCard()),
  };
}

/**
 * Local atomic store for per-subject Question Banks, Flashcards, FSRS Scheduling (`ts-fsrs`), and Multi-Deck Study Queues.
 */
class StudyDeckStore {
  constructor({ filePath = null, dataDir = null, configStore = null, getExamTasks = null } = {}) {
    const resolvedDir = dataDir || (filePath ? path.dirname(path.resolve(filePath)) : null) || getUserDataDir();
    this.filePath = filePath || path.join(resolvedDir, 'study_decks.json');
    this.logsPath = path.join(path.dirname(this.filePath), 'study_review_logs.json');
    this.mediaDir = path.join(path.dirname(this.filePath), 'study_media');
    this.configStore = configStore || null;
    this.getExamTasks = typeof getExamTasks === 'function' ? getExamTasks : null;
    this.journal = createChangeJournal({ dataDir: path.dirname(this.filePath) });
  }

  _computeExamPacingMap(decks = [], refNow = new Date()) {
    const map = new Map();
    const refMs = parseDateSafe(refNow, new Date()).getTime();
    const byDeckId = new Map((decks || []).map((d) => [d.id, d]));

    let rawTasks = [];
    try {
      rawTasks = this.getExamTasks ? this.getExamTasks() || [] : [];
    } catch {
      rawTasks = [];
    }

    const activeExams = rawTasks
      .filter((t) => t && !t.completed && t.isExam && t.dueDate && Array.isArray(t.linkedDeckIds) && t.linkedDeckIds.length)
      .map((t) => {
        const timePart = /^\d{2}:\d{2}$/.test(String(t.dueTime || '')) ? t.dueTime : '23:59';
        const dueMs = new Date(`${t.dueDate}T${timePart}:00`).getTime();
        return { ...t, dueMs };
      })
      .filter((t) => Number.isFinite(t.dueMs))
      .sort((a, b) => a.dueMs - b.dueMs);

    const linkedElsewhere = new Set();
    for (const exam of activeExams) {
      const validDeckIds = [...new Set(exam.linkedDeckIds.map(String))].filter((id) => byDeckId.has(id));
      if (!validDeckIds.length) continue;
      const daysLeft = Math.max(1, Math.ceil((exam.dueMs - refMs) / 86400000));
      const targetIntroDays = Math.max(1, daysLeft - 1);
      const unseenByDeck = new Map();
      let groupTotalUnseen = 0;
      let groupTotalCards = 0;
      for (const id of validDeckIds) {
        const d = byDeckId.get(id);
        let unseen = 0;
        for (const c of d.cards || []) {
          if (this._cardDueStatus(c, refNow).isNew) unseen += 1;
        }
        unseenByDeck.set(id, unseen);
        groupTotalUnseen += unseen;
        groupTotalCards += (d.cards || []).length;
      }
      const groupDailyNewTarget = groupTotalUnseen > 0 ? Math.ceil(groupTotalUnseen / targetIntroDays) : 0;

      for (const id of validDeckIds) {
        linkedElsewhere.add(id);
        if (map.has(id)) continue; // soonest exam wins per deck
        const deckUnseen = unseenByDeck.get(id) || 0;
        const share = groupTotalUnseen > 0 ? deckUnseen / groupTotalUnseen : 1 / validDeckIds.length;
        const deckDailyNewTarget = deckUnseen > 0 ? Math.max(1, Math.ceil(groupDailyNewTarget * share)) : 0;
        map.set(id, {
          examTaskId: exam.id,
          examTitle: exam.title,
          dueDate: exam.dueDate,
          daysLeft,
          targetIntroDays,
          deckCount: validDeckIds.length,
          linkedDeckIds: validDeckIds,
          groupTotalUnseen,
          groupTotalCards,
          groupDailyNewTarget,
          deckUnseen,
          deckDailyNewTarget,
        });
      }
    }

    // Standalone exam-priority decks without a linked Exam task use a 14-day default window
    for (const d of decks || []) {
      if (map.has(d.id)) continue;
      if (normalizeDeckPriority(d.priority) !== 'exam') continue;
      let unseen = 0;
      for (const c of d.cards || []) {
        if (this._cardDueStatus(c, refNow).isNew) unseen += 1;
      }
      const daysLeft = 14;
      const targetIntroDays = 13;
      const dailyNew = unseen > 0 ? Math.max(1, Math.ceil(unseen / targetIntroDays)) : 0;
      map.set(d.id, {
        examTaskId: null,
        examTitle: 'Exam Priority',
        dueDate: null,
        daysLeft,
        targetIntroDays,
        deckCount: 1,
        linkedDeckIds: [d.id],
        groupTotalUnseen: unseen,
        groupTotalCards: (d.cards || []).length,
        groupDailyNewTarget: dailyNew,
        deckUnseen: unseen,
        deckDailyNewTarget: dailyNew,
      });
    }
    return map;
  }

  saveMedia(payload = {}) {
    return this._media().save(payload);
  }

  loadMediaDataUrl(mediaId) {
    return this._media().loadDataUrl(mediaId);
  }

  _media() {
    return new ContentAddressedMedia({ dir: this.mediaDir });
  }

  _ingestMediaRef(val) {
    if (!val) return null;
    if (typeof val === 'string') {
      const s = val.trim();
      if (!s) return null;
      if (MEDIA_ID_RE.test(s)) return { mediaId: s, width: null, height: null };
      if (/^data:image\//i.test(s)) return this.saveMedia({ dataUrl: s });
      // Never ingest arbitrary local filesystem paths from card payloads (I-3b / I-8).
      return null;
    }
    if (typeof val === 'object') {
      if (val.mediaId && MEDIA_ID_RE.test(String(val.mediaId))) {
        return { mediaId: String(val.mediaId), width: val.width || null, height: val.height || null };
      }
      if (val.dataUrl || Buffer.isBuffer(val.buffer)) {
        return this.saveMedia({ dataUrl: val.dataUrl, buffer: val.buffer, filename: val.filename, mime: val.mime });
      }
    }
    return null;
  }

  ingestCardMedia(rawCard = {}) {
    const next = { ...(rawCard || {}) };
    const pRef = this._ingestMediaRef(next.promptImage ?? next.prompt_image);
    if (pRef) next.promptImage = pRef.mediaId;
    delete next.prompt_image;
    const aRef = this._ingestMediaRef(next.answerImage ?? next.answer_image);
    if (aRef) next.answerImage = aRef.mediaId;
    delete next.answer_image;

    const bgRef = this._ingestMediaRef(next.backgroundImage ?? next.background_image);
    if (bgRef) {
      next.backgroundImage = bgRef.mediaId;
      if (bgRef.width && !next.backgroundWidth && !next.background_width) next.backgroundWidth = bgRef.width;
      if (bgRef.height && !next.backgroundHeight && !next.background_height) next.backgroundHeight = bgRef.height;
      if (next.dropzones) next.dropzones = percentZones(next.dropzones, bgRef.width, bgRef.height);
    }
    delete next.background_image;

    const rawDrag = next.dragItems ?? next.drag_items;
    if (Array.isArray(rawDrag)) {
      next.dragItems = rawDrag.map((item) => {
        if (!item || typeof item !== 'object') return item;
        const copy = { ...item };
        const iRef = this._ingestMediaRef(copy.image);
        if (iRef) copy.image = iRef.mediaId;
        return copy;
      });
    }
    delete next.drag_items;
    return next;
  }

  _getStudySettings() {
    const fallback = {
      fsrs: {
        request_retention: 0.9,
        maximum_interval: 36500,
        enable_fuzz: true,
        enable_short_term: true,
        w: [],
      },
      daily_new_limit: 20,
      daily_review_limit: 200,
      default_scope: 'all',
      default_course: '',
      default_deck_ids: [],
      default_mode: 'fsrs',
      quiz_import_mode: 'existing_or_new',
      quiz_import_dedupe: true,
    };
    if (!this.configStore || typeof this.configStore.loadConfig !== 'function') return fallback;
    try {
      const cfg = this.configStore.loadConfig();
      const s = cfg && cfg.study && typeof cfg.study === 'object' ? cfg.study : {};
      return {
        ...fallback,
        ...s,
        fsrs: { ...fallback.fsrs, ...(s.fsrs || {}) },
      };
    } catch {
      return fallback;
    }
  }

  _getScheduler(priority = 'studying', examInfo = null) {
    const st = this._getStudySettings();
    const f = st.fsrs || {};
    let ret = Number.isFinite(Number(f.request_retention)) ? Number(f.request_retention) : 0.9;
    let maxInt = Number.isFinite(Number(f.maximum_interval)) ? Number(f.maximum_interval) : 36500;
    const prio = normalizeDeckPriority(priority);
    if (prio === 'exam' || examInfo) {
      ret = Math.min(0.95, ret + 0.03);
      const capDays = Number(examInfo?.daysLeft || 14);
      maxInt = Math.max(1, Math.min(maxInt, capDays));
    } else if (prio === 'maintaining') {
      ret = Math.max(0.8, ret - 0.05);
    }
    const opts = {
      request_retention: ret,
      maximum_interval: maxInt,
      enable_fuzz: f.enable_fuzz !== undefined ? Boolean(f.enable_fuzz) : true,
      enable_short_term: f.enable_short_term !== undefined ? Boolean(f.enable_short_term) : true,
    };
    if (Array.isArray(f.w) && (f.w.length === 17 || f.w.length === 19 || f.w.length === 21)) {
      opts.w = f.w.map((x) => Number(x));
    }
    return fsrs(generatorParameters(opts));
  }

  _fileStamp(p) {
    try {
      const st = fs.statSync(p);
      return `${st.mtimeMs}:${st.size}:${st.ino}`;
    } catch { return ''; }
  }

  _loadLogs() {
    const stamp = this._fileStamp(this.logsPath);
    if (stamp && this._logsCache?.stamp === stamp) return { version: 1, logs: this._logsCache.logs.slice() };
    try {
      const parsed = readJsonStrict(this.logsPath, { fallback: null });
      if (parsed && Array.isArray(parsed.logs)) {
        if (stamp) this._logsCache = { stamp, logs: parsed.logs };
        return { version: 1, logs: parsed.logs.slice() };
      }
    } catch { /* damaged logs backed up */ }
    this._logsCache = null;
    return { version: 1, logs: [] };
  }

  /** Adds review history and returns how many of the entries were kept. */
  _appendLogs(entries) {
    if (!entries?.length) return 0;
    return withLock(this.logsPath, () => {
      const store = this._loadLogs();
      store.logs = keptLogs([...store.logs, ...entries]);
      const kept = new Set(store.logs);
      const added = entries.filter((e) => kept.has(e));
      writeJsonAtomic(this.logsPath, { version: 1, logs: store.logs }, { mode: 0o600 });
      this._logsCache = { stamp: this._fileStamp(this.logsPath), logs: store.logs };
      // Noted after the write, so no record is left for history that was never saved.
      this.journal.append(added.map((e) => ({ entity: 'review', kind: 'created', id: e.id, deckId: e.deckId, cardId: e.cardId })));
      return added.length;
    });
  }

  _appendLog(entry) {
    this._appendLogs([entry]);
  }

  _getTodayReviewCounts(now = new Date()) {
    const logs = this._loadLogs().logs || [];
    const todayKey = localDayKey(now);
    let reviewedToday = 0;
    let newToday = 0;
    const perDay = new Map();

    for (const l of logs) {
      const k = localDayKey(l.reviewedAt || l.review);
      perDay.set(k, (perDay.get(k) || 0) + 1);
      if (k === todayKey) {
        reviewedToday += 1;
        if (l.wasNew) newToday += 1;
      }
    }

    let streakDays = 0;
    const cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    while (perDay.has(localDayKey(cursor))) {
      streakDays += 1;
      cursor.setDate(cursor.getDate() - 1);
    }

    // The last week, oldest first, for the Overview's activity bars.
    const lastDays = Array.from({ length: 7 }, (_, i) => {
      const day = localDayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6 + i));
      return { day, count: perDay.get(day) || 0 };
    });

    return { reviewedToday, newToday, streakDays, lastDays, totalLogged: logs.length, ownLogged: logs.filter((l) => !l.source).length };
  }

  findCard(cardId, deckId = null) {
    const cid = String(cardId || '').trim();
    if (!cid) return null;
    const decks = this._loadRaw().decks || [];
    const prefer = deckId ? decks.find((d) => d.id === String(deckId).trim()) : null;
    if (prefer) {
      const hit = (prefer.cards || []).find((c) => c.id === cid);
      if (hit) return { deck: prefer, card: hit };
    }
    for (const d of decks) {
      if (prefer && d.id === prefer.id) continue;
      const hit = (d.cards || []).find((c) => c.id === cid);
      if (hit) return { deck: d, card: hit };
    }
    return null;
  }

  _cardDueStatus(card, now = new Date()) {
    const f = card.fsrs ? toFsrsCard(card.fsrs, now) : createEmptyCard(now);
    const nowMs = now.getTime();
    const dueMs = f.due.getTime();
    const isNew = f.state === State.New;
    const isLearning = f.state === State.Learning || f.state === State.Relearning;
    const isDue = !isNew && dueMs <= nowMs;
    return { fsrsCard: f, isNew, isLearning, isDue, dueMs };
  }

  listDecks(courseCode = null, now = new Date()) {
    const store = this._loadRaw();
    const filterCode = courseCode ? String(courseCode).trim().toUpperCase() : '';
    const refNow = parseDateSafe(now, new Date());
    const examMap = this._computeExamPacingMap(store.decks || [], refNow);
    return store.decks
      .filter((d) => !filterCode || String(d.courseCode || '').toUpperCase().includes(filterCode))
      .map((d) => {
        const typeCounts = {};
        let dueCount = 0;
        let newCount = 0;
        let learningCount = 0;
        let masteredCount = 0;
        for (const c of d.cards || []) {
          typeCounts[c.type] = (typeCounts[c.type] || 0) + 1;
          const st = this._cardDueStatus(c, refNow);
          if (st.isNew) newCount += 1;
          else if (st.isDue) {
            dueCount += 1;
            if (st.isLearning) learningCount += 1;
          }
          if (st.fsrsCard.state === State.Review && st.fsrsCard.scheduled_days >= 14) {
            masteredCount += 1;
          }
        }
        const priority = normalizeDeckPriority(d.priority);
        const examSchedule = examMap.get(d.id) || null;
        const examHistory = Array.isArray(d.examHistory) ? d.examHistory.slice(0, MAX_EXAM_HISTORY_PER_DECK) : [];
        const latestAttempt = examHistory[0] || null;
        return {
          id: d.id,
          title: d.title,
          courseCode: d.courseCode || 'GENERAL',
          tags: normalizeTags(d.tags),
          priority,
          examSchedule,
          examAttemptCount: examHistory.length,
          lastExamAttempt: latestAttempt
            ? {
                id: latestAttempt.id,
                submittedAt: latestAttempt.submittedAt,
                elapsedSec: Number(latestAttempt.elapsedSec || 0),
                scorePct: Number(latestAttempt.scorePct || 0),
                correctCount: Number(latestAttempt.correctCount || 0),
                gradedTotal: Number(latestAttempt.gradedTotal || 0),
                totalQuestions: Number(latestAttempt.totalQuestions || 0),
              }
            : null,
          description: d.description || '',
          cardCount: (d.cards || []).length,
          dueCount,
          newCount,
          learningCount,
          masteredCount,
          typeCounts,
          updatedAt: d.updatedAt,
          createdAt: d.createdAt,
        };
      })
      .sort((a, b) => {
        const pa = PRIORITY_ORDER[a.priority] ?? 1;
        const pb = PRIORITY_ORDER[b.priority] ?? 1;
        if (pa !== pb) return pa - pb;
        return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
      });
  }

  getDeck(deckId) {
    const store = this._loadRaw();
    const deck = store.decks.find((d) => d.id === String(deckId)) || null;
    if (deck) {
      if (!Array.isArray(deck.tags)) deck.tags = [];
      deck.priority = normalizeDeckPriority(deck.priority);
      deck.examHistory = Array.isArray(deck.examHistory)
        ? deck.examHistory.slice(0, MAX_EXAM_HISTORY_PER_DECK).map((a) => normalizeExamAttempt(a, deck.id, deck.title))
        : [];
      const examMap = this._computeExamPacingMap(store.decks || [], new Date());
      deck.examSchedule = examMap.get(deck.id) || null;
    }
    return deck;
  }

  getExamHistory(deckId) {
    const deck = this.getDeck(deckId);
    if (!deck) throw new Error('Study deck not found.');
    return deck.examHistory || [];
  }

  saveExamAttempt(deckId, attemptPayload = {}) {
    const store = this._loadRaw();
    const idx = store.decks.findIndex((d) => d.id === String(deckId));
    if (idx < 0) throw new Error('Study deck not found.');
    const deck = store.decks[idx];
    const normalized = normalizeExamAttempt(attemptPayload, deck.id, deck.title);
    const prev = Array.isArray(deck.examHistory)
      ? deck.examHistory.map((a) => normalizeExamAttempt(a, deck.id, deck.title))
      : [];
    const next = [normalized, ...prev.filter((a) => a.id !== normalized.id)].slice(0, MAX_EXAM_HISTORY_PER_DECK);
    deck.examHistory = next;
    deck.updatedAt = new Date().toISOString();
    this._saveRaw(store);
    return { attempt: normalized, history: next };
  }

  /** Replaces a deck's attempts with those of another copy of PolyKit. The newest ones stay; returns how many. */
  writeExamHistory(deckId, attempts) {
    return this._withLock(() => {
      const store = this._loadRaw();
      const deck = store.decks.find((d) => d.id === String(deckId));
      if (!deck) throw new Error('Study deck not found.');
      deck.examHistory = attempts.map((a) => normalizeExamAttempt({ ...a, deckId: deck.id, deckTitle: deck.title }))
        .sort((a, b) => (a.submittedAt < b.submittedAt ? 1 : -1)).slice(0, MAX_EXAM_HISTORY_PER_DECK);
      this._saveRaw(store);
      return deck.examHistory.length;
    });
  }

  updateExamAttemptSelfGrade(deckId, attemptId, cardId, isOk) {
    const store = this._loadRaw();
    const idx = store.decks.findIndex((d) => d.id === String(deckId));
    if (idx < 0) throw new Error('Study deck not found.');
    const deck = store.decks[idx];
    const history = Array.isArray(deck.examHistory)
      ? deck.examHistory.map((a) => normalizeExamAttempt(a, deck.id, deck.title))
      : [];
    const attIdx = history.findIndex((a) => a.id === String(attemptId));
    if (attIdx < 0) throw new Error('Exam attempt not found.');
    const att = history[attIdx];
    const item = att.items.find((it) => it.cardId === String(cardId));
    if (item) {
      item.selfGrade = Boolean(isOk);
      item.kind = isOk ? 'correct' : 'wrong';
    }
    const updated = normalizeExamAttempt(att, deck.id, deck.title);
    history[attIdx] = updated;
    deck.examHistory = history.slice(0, MAX_EXAM_HISTORY_PER_DECK);
    deck.updatedAt = new Date().toISOString();
    this._saveRaw(store);
    return { attempt: updated, history: deck.examHistory };
  }

  /** `keep` ({ id, createdAt, notebookKey }): the deck is one from another copy of PolyKit and keeps those. */
  createDeck({ title, courseCode = 'GENERAL', tags = [], priority = 'studying', description = '', cards = [], ext } = {}, keep = {}) {
    const cleanTitle = String(title || '').trim();
    if (!cleanTitle) throw new Error('Deck title is required.');
    const now = new Date().toISOString();
    const normalizedCards = (Array.isArray(cards) ? cards : [])
      .map((c) => normalizeCard(this.ingestCardMedia(c)))
      .filter((c) => c.prompt);
    const deck = {
      id: keep.id || makeId('deck'),
      title: cleanTitle,
      courseCode: String(courseCode || 'GENERAL').trim().toUpperCase(),
      tags: normalizeTags(tags),
      priority: normalizeDeckPriority(priority),
      description: String(description || '').trim(),
      cards: normalizedCards,
      ...(cleanExt(ext) ? { ext: cleanExt(ext) } : {}),
      createdAt: keep.createdAt || now,
      updatedAt: now,
      ...(keep.notebookKey ? { notebookKey: keep.notebookKey } : {}),
    };
    const store = this._loadRaw();
    store.decks.push(deck);
    this._saveRaw(store);
    return deck;
  }

  mergeImportedQuestions({ targetDeckId = null, createNew = false, courseCode = 'GENERAL', title = null, cards = [], dedupe = true, tags = ['imported'], description = null, compactExisting = true } = {}) {
    const code = String(courseCode || 'GENERAL').trim().toUpperCase();
    const store = this._loadRaw();
    let deck = null;
    if (targetDeckId) {
      deck = store.decks.find((d) => d.id === String(targetDeckId)) || null;
      if (!deck) throw new Error(`Target study deck not found: ${targetDeckId}`);
    } else if (!createNew) {
      const deckTitle = title || `${code} Question Bank`;
      deck = store.decks.find((d) => String(d.courseCode || '').toUpperCase() === code && String(d.title || '').toLowerCase() === deckTitle.toLowerCase()) || null;
    }

    const now = new Date().toISOString();
    const incoming = (Array.isArray(cards) ? cards : [])
      .filter((c) => c && String(c.type || '').toLowerCase() !== 'description')
      .map((c) => normalizeCard(this.ingestCardMedia(c)))
      .filter((c) => c.prompt);

    if (!deck) {
      const deckTitle = String(title || `${code} Question Bank`).trim();
      deck = {
        id: makeId('deck'),
        title: deckTitle,
        courseCode: code,
        tags: Array.isArray(tags) && tags.length ? [...new Set(tags.map((t) => String(t).trim()).filter(Boolean))] : ['imported'],
        priority: 'studying',
        description: description || `Imported question bank for ${code}`,
        cards: [],
        createdAt: now,
        updatedAt: now,
      };
      store.decks.push(deck);
    }

    let added = 0;
    let updated = 0;
    let skippedDuplicates = 0;

    if (!dedupe) {
      deck.cards.push(...incoming);
      added = incoming.length;
    } else {
      const byFp = new Map();
      const kept = [];
      for (const c of deck.cards || []) {
        const fp = cardFingerprint(c);
        const prev = byFp.get(fp);
        if (prev && compactExisting) {
          mergeIntoExistingCard(prev, c);
        } else {
          if (!prev) byFp.set(fp, c);
          kept.push(c);
        }
      }
      deck.cards = kept;

      for (const c of incoming) {
        const fp = cardFingerprint(c);
        const existing = byFp.get(fp);
        if (existing) {
          if (mergeIntoExistingCard(existing, c)) {
            updated += 1;
          } else {
            skippedDuplicates += 1;
          }
          continue;
        }
        byFp.set(fp, c);
        deck.cards.push(c);
        added += 1;
      }
    }
    deck.updatedAt = now;
    this._saveRaw(store);
    return { deck, added, updated, skippedDuplicates, total: deck.cards.length };
  }

  mergeQuizQuestions(opts = {}) {
    const code = String(opts.courseCode || 'GENERAL').trim().toUpperCase();
    return this.mergeImportedQuestions({
      ...opts,
      title: opts.title || `${code} Quiz Question Bank`,
      tags: opts.tags || ['quiz-bank'],
      description: opts.description || `Quiz questions from ${code}`,
    });
  }

  deleteDecks(deckIds = []) {
    const idSet = new Set((Array.isArray(deckIds) ? deckIds : []).map((x) => String(x || '').trim()).filter(Boolean));
    if (!idSet.size) throw new Error('Select at least one deck to delete.');
    const store = this._loadRaw();
    const deletedIds = [];
    store.decks = (store.decks || []).filter((d) => {
      if (idSet.has(d.id)) {
        deletedIds.push(d.id);
        return false;
      }
      return true;
    });
    if (deletedIds.length) this._saveRaw(store);
    return { deletedIds, deletedCount: deletedIds.length, remainingCount: store.decks.length };
  }

  listTrashedDecks() {
    return deckTrash.listTrashed(this._loadRaw());
  }

  trashDecks(deckIds = [], now = new Date()) {
    const store = this._loadRaw();
    const res = deckTrash.trashDecks(store, deckIds, now);
    if (res.trashedCount) this._saveRaw(store);
    return res;
  }

  restoreDeck(deckId, now = new Date()) {
    const store = this._loadRaw();
    const res = deckTrash.restoreDeck(store, deckId, now);
    this._saveRaw(store);
    return res;
  }

  deleteTrashedDeckForever(deckId) {
    const store = this._loadRaw();
    const res = deckTrash.deleteTrashedForever(store, deckId);
    this._saveRaw(store);
    return res;
  }

  emptyDeckTrash() {
    const store = this._loadRaw();
    const res = deckTrash.emptyTrash(store);
    if (res.deletedCount) this._saveRaw(store);
    return res;
  }

  purgeDeckTrash({ olderThanDays = deckTrash.TRASH_DAYS, nowMs = Date.now() } = {}) {
    const store = this._loadRaw();
    const res = deckTrash.purgeExpired(store, nowMs, olderThanDays);
    if (res.purged) this._saveRaw(store);
    return res;
  }

  mergeDecks({
    deckIds = [],
    title = '',
    courseCode = '',
    tags = undefined,
    priority = 'studying',
    deleteSources = true,
    dedupe = true,
  } = {}) {
    const orderedIds = [...new Set((Array.isArray(deckIds) ? deckIds : []).map((x) => String(x || '').trim()).filter(Boolean))];
    if (orderedIds.length < 2) throw new Error('Select at least 2 decks to merge.');
    const store = this._loadRaw();
    const sources = orderedIds.map((id) => store.decks.find((d) => d.id === id)).filter(Boolean);
    if (sources.length < 2) throw new Error('Selected source decks were not found.');

    const resolvedTitle = String(title || '').trim() || sources.map((d) => d.title).slice(0, 2).join(' + ');
    const firstCourse = String(courseCode || sources[0].courseCode || 'GENERAL').trim().toUpperCase();
    const allCoursesSame = sources.every((d) => String(d.courseCode || 'GENERAL').toUpperCase() === firstCourse);
    const mergedCourse = courseCode ? firstCourse : (allCoursesSame ? firstCourse : 'GENERAL');
    const mergedTags = tags !== undefined
      ? normalizeTags(tags)
      : normalizeTags(sources.flatMap((d) => d.tags || []));
    const mergedPriority = normalizeDeckPriority(
      sources.some((d) => normalizeDeckPriority(d.priority) === 'exam') ? 'exam' : priority
    );

    const combinedCards = [];
    const byFp = new Map();
    for (const src of sources) {
      for (const rawCard of src.cards || []) {
        const clone = JSON.parse(JSON.stringify(rawCard));
        clone.id = makeId('card');
        // When keeping source decks, clones must not duplicate notebook blockIds across two decks.
        if (!deleteSources && clone.source?.kind === 'notebook') {
          clone.source = { kind: 'manual' };
        }
        if (!dedupe) {
          combinedCards.push(clone);
          continue;
        }
        const fp = cardFingerprint(clone);
        const existing = byFp.get(fp);
        if (existing) {
          mergeIntoExistingCard(existing, clone);
        } else {
          byFp.set(fp, clone);
          combinedCards.push(clone);
        }
      }
    }

    const now = new Date().toISOString();
    const mergedDeck = {
      id: makeId('deck'),
      title: resolvedTitle,
      courseCode: mergedCourse,
      tags: mergedTags,
      priority: mergedPriority,
      description: `Merged from ${sources.length} decks (${sources.map((s) => s.title).join(', ')})`,
      cards: combinedCards,
      archivedCards: deleteSources ? sources.flatMap((s) => s.archivedCards || []) : [],
      createdAt: now,
      updatedAt: now,
    };

    if (deleteSources) {
      const dropSet = new Set(sources.map((s) => s.id));
      store.decks = store.decks.filter((d) => !dropSet.has(d.id));
    }
    store.decks.push(mergedDeck);
    this._saveRaw(store);
    return { deck: mergedDeck, mergedFromCount: sources.length, cardCount: combinedCards.length };
  }

  bulkCardAction({ action, items = [] } = {}) {
    const cleanAction = String(action || '').trim().toLowerCase();
    if (!['delete', 'reset_fsrs'].includes(cleanAction)) {
      throw new Error(`Unsupported bulk card action: ${action}`);
    }
    const list = Array.isArray(items) ? items : [];
    if (!list.length) return { updatedCount: 0 };

    const byDeck = new Map();
    for (const item of list) {
      const dId = String(item?.deckId || '').trim();
      const cId = String(item?.cardId || '').trim();
      if (!dId || !cId) continue;
      if (!byDeck.has(dId)) byDeck.set(dId, new Set());
      byDeck.get(dId).add(cId);
    }

    const store = this._loadRaw();
    const now = new Date();
    const nowIso = now.toISOString();
    let updatedCount = 0;

    for (const deck of store.decks || []) {
      const targetSet = byDeck.get(deck.id);
      if (!targetSet || !targetSet.size) continue;
      if (cleanAction === 'delete') {
        const before = (deck.cards || []).length;
        deck.cards = (deck.cards || []).filter((c) => !targetSet.has(String(c.id)));
        const delta = before - deck.cards.length;
        if (delta > 0) {
          updatedCount += delta;
          deck.updatedAt = nowIso;
        }
      } else if (cleanAction === 'reset_fsrs') {
        let changed = 0;
        for (const c of deck.cards || []) {
          if (targetSet.has(String(c.id))) {
            c.fsrs = serializeFsrsCard(createEmptyCard(now), now);
            changed += 1;
          }
        }
        if (changed > 0) {
          updatedCount += changed;
          deck.updatedAt = nowIso;
        }
      }
    }

    if (updatedCount > 0) this._saveRaw(store);
    if (updatedCount > 0 && cleanAction === 'reset_fsrs') this._noteProgress([...byDeck.keys()].filter((id) => store.decks.some((d) => d.id === id)));
    return { updatedCount, action: cleanAction };
  }

  editDeck(deckId, { action, title, courseCode, tags, priority, description, cards, cardIds, cardId, card, expectedRevision } = {}) {
    const id = String(deckId || '').trim();
    if (!id) throw new Error('deck_id is required.');
    const store = this._loadRaw();
    const idx = store.decks.findIndex((d) => d.id === id);
    if (idx < 0) throw new Error(`Study deck not found: ${id}`);

    if (action === 'delete_deck') {
      const removed = store.decks.splice(idx, 1)[0];
      this._saveRaw(store);
      return { deleted: true, id: removed.id, title: removed.title };
    }

    const deck = store.decks[idx];
    const now = new Date().toISOString();

    if (action === 'rename' || action === 'update_meta') {
      if (title && String(title).trim()) deck.title = String(title).trim();
      if (courseCode && String(courseCode).trim()) {
        deck.courseCode = String(courseCode).trim().toUpperCase();
      }
      if (tags !== undefined) deck.tags = normalizeTags(tags);
      if (priority !== undefined) deck.priority = normalizeDeckPriority(priority);
      if (description !== undefined) deck.description = String(description || '').trim();
    } else if (action === 'set_priority') {
      deck.priority = normalizeDeckPriority(priority);
    } else if (action === 'add_cards') {
      const incoming = (Array.isArray(cards) ? cards : [])
        .map((c) => normalizeCard(this.ingestCardMedia(c)))
        .filter((c) => c.prompt);
      deck.cards.push(...incoming);
    } else if (action === 'update_card') {
      const targetId = String(cardId || card?.id || '').trim();
      if (!targetId) throw new Error('cardId is required for update_card.');
      const cIdx = (deck.cards || []).findIndex((c) => String(c.id) === targetId);
      if (cIdx < 0) throw new Error(`Card not found: ${targetId}`);
      const prevCard = deck.cards[cIdx];
      // An editor says which version it opened: a card changed since then is not overwritten.
      if (expectedRevision !== undefined && Number(expectedRevision) !== (prevCard.rev || 0)) {
        throw new ConflictError('The question changed since it was opened', { expectedRevision, actualRevision: prevCard.rev || 0 });
      }
      const withMedia = this.ingestCardMedia(card || {});
      const nextCard = normalizeCard({
        ...withMedia,
        id: prevCard.id,
        source: card?.source || prevCard.source,
        stats: prevCard.stats,
        fsrs: prevCard.fsrs,
        ext: { ...(prevCard.ext || {}), ...(withMedia.ext || {}) },
      });
      if (!nextCard.prompt) throw new Error('Card prompt cannot be empty.');
      deck.cards[cIdx] = nextCard;
    } else if (action === 'remove_cards') {
      const idSet = new Set((Array.isArray(cardIds) ? cardIds : []).map((x) => String(x)));
      deck.cards = (deck.cards || []).filter((c) => !idSet.has(String(c.id)));
    } else if (action === 'deduplicate') {
      const byFp = new Map();
      const kept = [];
      let removed = 0;
      for (const c of deck.cards || []) {
        const fp = cardFingerprint(c);
        const existing = byFp.get(fp);
        if (existing) {
          mergeIntoExistingCard(existing, c);
          removed += 1;
        } else {
          byFp.set(fp, c);
          kept.push(c);
        }
      }
      deck.cards = kept;
      deck.updatedAt = now;
      this._saveRaw(store);
      return { deck, removed, total: kept.length };
    } else if (action === 'record_review' && Array.isArray(cardIds)) {
      const easySet = new Set((Array.isArray(cards) ? cards : []).map((x) => String(x)));
      for (const c of deck.cards || []) {
        if (cardIds.includes(c.id)) {
          c.stats = c.stats || { reviews: 0, easyCount: 0, lastReviewedAt: null };
          c.stats.reviews += 1;
          if (easySet.has(c.id)) c.stats.easyCount += 1;
          c.stats.lastReviewedAt = now;
        }
      }
    } else {
      throw new Error(`Unsupported edit action: ${action}`);
    }

    deck.updatedAt = now;
    this._saveRaw(store);
    return deck;
  }

  previewReview(deckId, cardId, now = new Date()) {
    const store = this._loadRaw();
    const deck = store.decks.find((d) => d.id === String(deckId));
    if (!deck) throw new Error(`Study deck not found: ${deckId}`);
    const card = (deck.cards || []).find((c) => c.id === String(cardId));
    if (!card) throw new Error(`Card not found: ${cardId}`);
    const refNow = parseDateSafe(now, new Date());
    const examMap = this._computeExamPacingMap(store.decks || [], refNow);
    const scheduler = this._getScheduler(deck.priority, examMap.get(deck.id) || null);
    const scheduling = scheduler.repeat(toFsrsCard(card.fsrs, refNow), refNow);

    return FSRS_GRADES.map((grade) => {
      const rec = scheduling[grade];
      return {
        rating: grade,
        label: FSRS_LABELS[grade],
        due: rec.card.due.toISOString(),
        scheduledDays: rec.card.scheduled_days,
        nextState: rec.card.state,
        intervalLabel: formatIntervalLabel(rec.card.due, refNow),
      };
    });
  }

  reviewCard(deckId, cardId, ratingInput, now = new Date()) {
    const id = String(deckId || '').trim();
    const cid = String(cardId || '').trim();
    const rating = Number(ratingInput);
    if (!FSRS_GRADES.includes(rating)) {
      throw new Error(`Invalid FSRS rating: ${ratingInput} (expected 1=Again, 2=Hard, 3=Good, 4=Easy)`);
    }
    return this._withLock(() => {
      const store = this._loadRaw();
      const dIdx = store.decks.findIndex((d) => d.id === id);
      if (dIdx < 0) throw new Error(`Study deck not found: ${id}`);
      const deck = store.decks[dIdx];
      const cIdx = (deck.cards || []).findIndex((c) => c.id === cid);
      if (cIdx < 0) throw new Error(`Card not found: ${cid}`);

      const card = deck.cards[cIdx];
      const refNow = parseDateSafe(now, new Date());
      const fsrsBefore = toFsrsCard(card.fsrs, refNow);
      const wasNew = fsrsBefore.state === State.New;

      const examMap = this._computeExamPacingMap(store.decks || [], refNow);
      const scheduler = this._getScheduler(deck.priority, examMap.get(deck.id) || null);
      const chosen = scheduler.repeat(fsrsBefore, refNow)[rating];
      if (!chosen || !chosen.card) throw new Error('Failed to compute FSRS schedule.');

      card.fsrs = serializeFsrsCard(chosen.card, refNow);
      card.stats = card.stats || { reviews: 0, easyCount: 0, lastReviewedAt: null };
      card.stats.reviews += 1;
      if (rating === Rating.Good || rating === Rating.Easy) card.stats.easyCount += 1;
      card.stats.lastReviewedAt = refNow.toISOString();

      deck.updatedAt = refNow.toISOString();
      this._saveRaw(store);

      const logEntry = {
        id: makeId('rev'), deckId: deck.id, cardId: card.id, courseCode: deck.courseCode || 'GENERAL',
        reviewedAt: refNow.toISOString(), wasNew, rating: chosen.log.rating, state: chosen.log.state,
        due: chosen.log.due instanceof Date ? chosen.log.due.toISOString() : chosen.log.due,
        stability: chosen.log.stability, difficulty: chosen.log.difficulty,
        elapsed_days: chosen.log.elapsed_days, scheduled_days: chosen.log.scheduled_days,
      };
      this._appendLog(logEntry);

      const nextScheduling = scheduler.repeat(toFsrsCard(card.fsrs, refNow), refNow);
      const nextPreview = FSRS_GRADES.map((g) => ({
        rating: g, label: FSRS_LABELS[g],
        due: nextScheduling[g].card.due.toISOString(),
        scheduledDays: nextScheduling[g].card.scheduled_days,
        nextState: nextScheduling[g].card.state,
        intervalLabel: formatIntervalLabel(nextScheduling[g].card.due, refNow),
      }));
      return { card, log: logEntry, nextPreview, todayCounts: this._getTodayReviewCounts(refNow) };
    });
  }

  /** Batch FSRS update (1 lock + 1 deck save + 1 log write), used by Exam Mode submission. */
  reviewCards(reviews = [], now = new Date()) {
    const list = Array.isArray(reviews) ? reviews : [];
    if (!list.length) return { count: 0, todayCounts: this._getTodayReviewCounts(parseDateSafe(now, new Date())) };
    return this._withLock(() => {
      const store = this._loadRaw();
      const refNow = parseDateSafe(now, new Date());
      const examMap = this._computeExamPacingMap(store.decks || [], refNow);
      const byId = new Map((store.decks || []).map((d) => [d.id, d]));
      const logs = [];
      for (const item of list) {
        const rating = Number(item?.rating);
        if (!FSRS_GRADES.includes(rating)) continue;
        const deck = byId.get(String(item?.deckId || '').trim());
        const card = deck?.cards?.find((c) => c.id === String(item?.cardId || '').trim());
        if (!deck || !card) continue;
        const before = toFsrsCard(card.fsrs, refNow);
        const chosen = this._getScheduler(deck.priority, examMap.get(deck.id) || null).repeat(before, refNow)[rating];
        if (!chosen?.card) continue;
        card.fsrs = serializeFsrsCard(chosen.card, refNow);
        card.stats = card.stats || { reviews: 0, easyCount: 0, lastReviewedAt: null };
        card.stats.reviews += 1;
        if (rating === Rating.Good || rating === Rating.Easy) card.stats.easyCount += 1;
        card.stats.lastReviewedAt = refNow.toISOString();
        deck.updatedAt = refNow.toISOString();
        logs.push({
          id: makeId('rev'), deckId: deck.id, cardId: card.id, courseCode: deck.courseCode || 'GENERAL',
          reviewedAt: refNow.toISOString(), wasNew: before.state === State.New,
          rating: chosen.log.rating, state: chosen.log.state,
          due: chosen.log.due instanceof Date ? chosen.log.due.toISOString() : chosen.log.due,
          stability: chosen.log.stability, difficulty: chosen.log.difficulty,
          elapsed_days: chosen.log.elapsed_days, scheduled_days: chosen.log.scheduled_days,
        });
      }
      if (logs.length) {
        this._saveRaw(store);
        this._appendLogs(logs);
      }
      return { count: logs.length, todayCounts: this._getTodayReviewCounts(refNow) };
    });
  }

  resetCardFsrs(deckId, cardId) {
    const store = this._loadRaw();
    const deck = store.decks.find((d) => d.id === String(deckId));
    if (!deck) throw new Error(`Study deck not found: ${deckId}`);
    const card = (deck.cards || []).find((c) => c.id === String(cardId));
    if (!card) throw new Error(`Card not found: ${cardId}`);
    const now = new Date();
    card.fsrs = serializeFsrsCard(createEmptyCard(now), now);
    deck.updatedAt = now.toISOString();
    this._saveRaw(store);
    this._noteProgress([deck.id]);
    return card;
  }

  resolveDecksForScope({ scope = 'all', courseCode = '', tag = '', deckIds = [] } = {}) {
    const store = this._loadRaw();
    const allDecks = store.decks || [];
    const cleanScope = String(scope || 'all').toLowerCase();
    const cleanCourse = String(courseCode || '').trim().toUpperCase();
    const cleanTag = String(tag || '').trim().toLowerCase();
    const idSet = new Set((Array.isArray(deckIds) ? deckIds : []).map((x) => String(x)));

    if (cleanScope === 'single' || cleanScope === 'deck') {
      if (!idSet.size) return [];
      const firstId = [...idSet][0];
      return allDecks.filter((d) => d.id === firstId);
    }
    if (cleanScope === 'decks') {
      return allDecks.filter((d) => idSet.has(d.id));
    }
    if (cleanScope === 'course') {
      return allDecks.filter((d) => {
        if (normalizeDeckPriority(d.priority) === 'paused') return false;
        const courseOk = !cleanCourse || String(d.courseCode || '').toUpperCase() === cleanCourse;
        const tagOk = !cleanTag || normalizeTags(d.tags).includes(cleanTag);
        return courseOk && tagOk;
      });
    }
    if (cleanScope === 'tag') {
      return allDecks.filter((d) => normalizeDeckPriority(d.priority) !== 'paused' && (!cleanTag || normalizeTags(d.tags).includes(cleanTag)));
    }
    // Subject-agnostic 'all' (excludes paused decks from Daily Review, optional tag filter)
    return allDecks.filter((d) => normalizeDeckPriority(d.priority) !== 'paused' && (!cleanTag || normalizeTags(d.tags).includes(cleanTag)));
  }

  buildStudyQueue({
    scope = 'all',
    courseCode = '',
    tag = '',
    deckIds = [],
    mode = 'fsrs',
    cardTypes = [],
    includeUpcoming = false,
    now = new Date(),
  } = {}) {
    const refNow = parseDateSafe(now, new Date());
    const decks = this.resolveDecksForScope({ scope, courseCode, tag, deckIds });
    const storeAll = this._loadRaw().decks || [];
    const examMap = this._computeExamPacingMap(storeAll, refNow);
    const isMultiScope = !['deck', 'single'].includes(String(scope || 'all').toLowerCase());
    const rawTypes = Array.isArray(cardTypes)
      ? cardTypes
      : typeof cardTypes === 'string'
        ? cardTypes.split(',')
        : [];
    const typeFilter = new Set(
      rawTypes
        .map((t) => String(t || '').trim().toLowerCase())
        .filter((t) => t && t !== 'all')
    );
    const settings = this._getStudySettings();
    const todayCounts = this._getTodayReviewCounts(refNow);
    const remainingNew = Math.max(0, Number(settings.daily_new_limit ?? 20) - todayCounts.newToday);
    const remainingRev = Math.max(0, Number(settings.daily_review_limit ?? 200) - todayCounts.reviewedToday);

    const learningDue = [];
    const reviewDue = [];
    const newCards = [];
    const examNewBuckets = new Map(); // deckId -> card[]
    const regularNewCards = [];
    const allMatching = [];

    for (const d of decks) {
      const dTags = normalizeTags(d.tags);
      const dPrio = normalizeDeckPriority(d.priority);
      const dExam = examMap.get(d.id) || null;
      const prioRank = dExam ? 0 : (PRIORITY_ORDER[dPrio] ?? 1);
      for (const c of d.cards || []) {
        if (typeFilter.size && !typeFilter.has(c.type)) continue;
        const st = this._cardDueStatus(c, refNow);
        const enriched = {
          ...c,
          deckId: d.id,
          deckTitle: d.title,
          courseCode: d.courseCode || 'GENERAL',
          deckTags: dTags,
          deckPriority: dPrio,
          examSchedule: dExam,
          fsrsStatus: st.isNew ? 'new' : st.isDue ? (st.isLearning ? 'learning' : 'due') : 'scheduled',
        };
        allMatching.push(enriched);

        if (st.isNew) {
          newCards.push({ card: enriched, st, prioRank, dPrio, dExam });
          if (dPrio === 'maintaining' && isMultiScope) {
            // Maintaining decks only serve due reviews in multi-deck Daily Review
          } else if (dPrio === 'exam' || dExam) {
            if (!examNewBuckets.has(d.id)) examNewBuckets.set(d.id, { cards: [], dExam });
            examNewBuckets.get(d.id).cards.push(enriched);
          } else {
            regularNewCards.push(enriched);
          }
        } else if (st.isDue && st.isLearning) {
          learningDue.push({ card: enriched, st, prioRank, examDays: dExam?.daysLeft ?? 999 });
        } else if (st.isDue) {
          reviewDue.push({ card: enriched, st, prioRank, examDays: dExam?.daysLeft ?? 999 });
        }
      }
    }

    const dueSort = (a, b) => {
      if (a.prioRank !== b.prioRank) return a.prioRank - b.prioRank;
      if (a.examDays !== b.examDays) return a.examDays - b.examDays;
      return a.st.dueMs - b.st.dueMs;
    };
    learningDue.sort(dueSort);
    reviewDue.sort(dueSort);

    let items;
    if (mode === 'fsrs') {
      if (!includeUpcoming) {
        const revSlice = [...learningDue, ...reviewDue]
          .slice(0, remainingRev)
          .map((x) => x.card);
        const revLeftAfterReviews = Math.max(0, remainingRev - revSlice.length);

        // Interleave Exam-linked decks proportionally round-robin so multi-deck exams stay balanced
        const examNewQueue = [];
        const activeBuckets = [...examNewBuckets.entries()]
          .map(([dId, info]) => {
            const target = Math.max(1, Number(info.dExam?.deckDailyNewTarget || info.cards.length));
            return { dId, target, taken: 0, cards: info.cards, cursor: 0, daysLeft: info.dExam?.daysLeft ?? 14 };
          })
          .sort((a, b) => a.daysLeft - b.daysLeft);

        let progressed = true;
        while (progressed) {
          progressed = false;
          for (const b of activeBuckets) {
            if (b.cursor < b.cards.length && b.taken < b.target) {
              examNewQueue.push(b.cards[b.cursor++]);
              b.taken += 1;
              progressed = true;
            }
          }
        }
        const examCap = Math.min(revLeftAfterReviews, Math.max(remainingNew, examNewQueue.length));
        const chosenExamNew = examNewQueue.slice(0, examCap);
        const regNewBudget = Math.max(0, Math.min(remainingNew - chosenExamNew.length, revLeftAfterReviews - chosenExamNew.length));
        const chosenRegNew = regularNewCards.slice(0, regNewBudget);
        items = [...revSlice, ...chosenExamNew, ...chosenRegNew];
      } else {
        items = allMatching;
      }

      const schedByDeck = new Map();
      items = items.map((item) => {
        if (!schedByDeck.has(item.deckId)) {
          schedByDeck.set(item.deckId, this._getScheduler(item.deckPriority, item.examSchedule));
        }
        const scheduler = schedByDeck.get(item.deckId);
        const scheduling = scheduler.repeat(toFsrsCard(item.fsrs, refNow), refNow);
        return {
          ...item,
          preview: FSRS_GRADES.map((g) => ({
            rating: g,
            label: FSRS_LABELS[g],
            due: scheduling[g].card.due.toISOString(),
            scheduledDays: scheduling[g].card.scheduled_days,
            nextState: scheduling[g].card.state,
            intervalLabel: formatIntervalLabel(scheduling[g].card.due, refNow),
          })),
        };
      });
    } else {
      items = allMatching;
    }

    const examSummaryMap = new Map();
    for (const d of decks) {
      const ex = examMap.get(d.id);
      if (ex) {
        const key = ex.examTaskId || `deck_${d.id}`;
        if (!examSummaryMap.has(key)) examSummaryMap.set(key, ex);
      }
    }

    return {
      scope,
      mode,
      decksUsed: decks.map((d) => ({
        id: d.id,
        title: d.title,
        courseCode: d.courseCode || 'GENERAL',
        tags: normalizeTags(d.tags),
        priority: normalizeDeckPriority(d.priority),
        examSchedule: examMap.get(d.id) || null,
        cardCount: (d.cards || []).length,
      })),
      examSummary: [...examSummaryMap.values()],
      totalMatching: allMatching.length,
      dueCount: learningDue.length + reviewDue.length,
      learningCount: learningDue.length,
      reviewDueCount: reviewDue.length,
      newCount: newCards.length,
      todayCounts,
      limits: {
        daily_new_limit: settings.daily_new_limit,
        daily_review_limit: settings.daily_review_limit,
        remainingNew,
        remainingRev,
      },
      items,
    };
  }

  getHubStats(now = new Date()) {
    const refNow = parseDateSafe(now, new Date());
    const decks = this.listDecks(null, refNow);
    const settings = this._getStudySettings();
    const todayCounts = this._getTodayReviewCounts(refNow);

    let totalCards = 0;
    let dueCount = 0;
    let newCount = 0;
    let learningCount = 0;
    let masteredCount = 0;
    const coursesMap = new Map();
    const tagSet = new Set();

    for (const d of decks) {
      totalCards += d.cardCount;
      if (d.priority !== 'paused') {
        dueCount += d.dueCount;
        newCount += d.newCount;
        learningCount += d.learningCount;
      }
      masteredCount += d.masteredCount;

      const code = d.courseCode || 'GENERAL';
      const cur = coursesMap.get(code) || { courseCode: code, decks: 0, cards: 0, due: 0, newCards: 0 };
      cur.decks += 1;
      cur.cards += d.cardCount;
      if (d.priority !== 'paused') {
        cur.due += d.dueCount;
        cur.newCards += d.newCount;
      }
      coursesMap.set(code, cur);

      for (const t of d.tags || []) tagSet.add(t);
    }

    return {
      totalDecks: decks.length,
      totalCards,
      dueCount,
      newCount,
      learningCount,
      masteredCount,
      todayCounts,
      limits: {
        daily_new_limit: settings.daily_new_limit,
        daily_review_limit: settings.daily_review_limit,
      },
      coursesSummary: [...coursesMap.values()].sort((a, b) => a.courseCode.localeCompare(b.courseCode)),
      tags: [...tagSet].sort(),
      decks,
    };
  }

  /** Cards without ids or review history, plus the pictures they use as data URLs. */
  portableCards(cards) {
    const mediaIds = new Set();
    const exportedCards = (cards || []).map((c) => {
      for (const key of ['promptImage', 'answerImage']) if (c[key] && MEDIA_ID_RE.test(c[key])) mediaIds.add(c[key]);
      if (c.backgroundImage && MEDIA_ID_RE.test(c.backgroundImage)) mediaIds.add(c.backgroundImage);
      for (const di of c.dragItems || []) {
        if (di?.image && MEDIA_ID_RE.test(di.image)) mediaIds.add(di.image);
      }
      mediaIdsIn(c.data, mediaIds);
      mediaIdsIn(c.ext, mediaIds);
      const out = {
        type: c.type,
        prompt: c.prompt,
        answerText: c.answerText,
        explanation: c.explanation || '',
        options: c.options || [],
        correctIndices: c.correctIndices || [],
        pairs: c.pairs || [],
        acceptedAnswers: c.acceptedAnswers || [],
      };
      for (const k of [
        'promptHtml', 'promptImage', 'promptImageAlt', 'answerImage', 'answerImageAlt', 'multiSelect', 'caseSensitive',
        'numericAnswer', 'tolerance', 'unit', 'formula', 'variables',
        'template', 'templateHtml', 'blanks', 'gaps', 'choices', 'items', 'gradingMode',
        'backgroundImage', 'backgroundWidth', 'backgroundHeight',
        'dragItems', 'markers', 'dropzones', 'weight', 'data', 'ext',
      ]) {
        if (c[k] !== undefined && c[k] !== '' && c[k] !== null) out[k] = c[k];
      }
      return out;
    });
    const media = {};
    for (const id of mediaIds) {
      try {
        const loaded = this.loadMediaDataUrl(id);
        if (loaded?.dataUrl) media[id] = loaded.dataUrl;
      } catch {
        // a name in an addon's data that only looks like a picture id
      }
    }
    return { cards: exportedCards, media };
  }

  exportDeck(deckId) {
    const deck = this.getDeck(deckId);
    if (!deck) throw new Error('Study deck not found.');
    const { cards: exportedCards, media } = this.portableCards(deck.cards);
    return {
      format: 'polydeck',
      version: 2,
      title: deck.title,
      courseCode: deck.courseCode,
      tags: normalizeTags(deck.tags),
      priority: normalizeDeckPriority(deck.priority),
      description: deck.description || '',
      ...(deck.ext ? { ext: deck.ext } : {}),
      exportedAt: new Date().toISOString(),
      cards: exportedCards,
      ...(Object.keys(media).length ? { media } : {}),
    };
  }

  /** Saves a share file's pictures: the id each had there -> its id here. */
  adoptMedia(media) {
    const idMap = new Map();
    if (!media || typeof media !== 'object') return idMap;
    for (const [oldId, dataUrl] of Object.entries(media)) {
      try {
        if (typeof dataUrl === 'string' && /^data:image\//i.test(dataUrl)) {
          idMap.set(oldId, this.saveMedia({ dataUrl, filename: oldId }).mediaId);
        }
      } catch {
        // ignore broken bundled media
      }
    }
    return idMap;
  }

  importDeck(payload) {
    if (!payload || typeof payload !== 'object' || !Array.isArray(payload.cards)) {
      throw new Error('Invalid .polydeck file: missing cards array.');
    }
    const idMap = this.adoptMedia(payload.media);
    const remapId = (id) => (id && idMap.has(id) ? idMap.get(id) : id);
    return this.createDeck({
      title: payload.title || 'Imported Study Deck',
      courseCode: payload.courseCode || 'GENERAL',
      tags: payload.tags || [],
      priority: payload.priority || 'studying',
      description: payload.description || '',
      ext: renameMediaIds(payload.ext, idMap),
      cards: payload.cards.map((c) => ({
        ...c,
        ...(c.data ? { data: renameMediaIds(c.data, idMap) } : {}),
        ...(c.ext ? { ext: renameMediaIds(c.ext, idMap) } : {}),
        ...(c.promptImage ? { promptImage: remapId(c.promptImage) } : {}),
        ...(c.answerImage ? { answerImage: remapId(c.answerImage) } : {}),
        ...(c.backgroundImage ? { backgroundImage: remapId(c.backgroundImage) } : {}),
        ...(Array.isArray(c.dragItems)
          ? { dragItems: c.dragItems.map((di) => ({ ...di, ...(di?.image ? { image: remapId(di.image) } : {}) })) }
          : {}),
        source: { kind: 'import' },
      })),
    });
  }
}

Object.assign(StudyDeckStore.prototype, require('./study/notebookSync')({ normalizeCard }));
Object.assign(StudyDeckStore.prototype, require('./study/progress')({ newProgress: () => serializeFsrsCard(createEmptyCard()) }));
require('./study/persistence')(StudyDeckStore);

module.exports = {
  StudyDeckStore,
  MAX_EXAM_HISTORY_PER_DECK,
  evaluateCalculatedFormula,
  MEDIA_ID_RE,
  VALID_TYPES,
  Rating,
  State,
};

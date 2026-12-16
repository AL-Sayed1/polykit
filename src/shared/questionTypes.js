// Single source of truth for PolyKit's 14 built-in Study Hub question types, labels, and aliases (UMD).
// Consumed by services/study/questionTypes, studyQuestionWidgets.js, features/study/hub.js, mcp/tools/study.js,
// Help docs, website build, and scripts/build-addon-skill.js.
(function attachPolyKitQuestionTypes(global) {
  'use strict';

  const QUESTION_TYPES = Object.freeze([
    Object.freeze({ id: 'flashcard', label: 'Flashcard', coreMoodle: true }),
    Object.freeze({ id: 'mcq', label: 'MCQ', coreMoodle: true }),
    Object.freeze({ id: 'truefalse', label: 'True / False', coreMoodle: true }),
    Object.freeze({ id: 'shortanswer', label: 'Short Answer', coreMoodle: true }),
    Object.freeze({ id: 'numerical', label: 'Numerical', coreMoodle: true }),
    Object.freeze({ id: 'calculated', label: 'Calculated', coreMoodle: true }),
    Object.freeze({ id: 'match', label: 'Matching', coreMoodle: true }),
    Object.freeze({ id: 'cloze', label: 'Cloze (Blanks)', coreMoodle: true }),
    Object.freeze({ id: 'gapselect', label: 'Select Missing Words', coreMoodle: true }),
    Object.freeze({ id: 'ddwtos', label: 'Drag Words into Text', coreMoodle: true }),
    Object.freeze({ id: 'ordering', label: 'Ordering', coreMoodle: true }),
    Object.freeze({ id: 'ddimageortext', label: 'Drag onto Image', coreMoodle: true }),
    Object.freeze({ id: 'ddmarker', label: 'Drag Markers', coreMoodle: true }),
    Object.freeze({ id: 'essay', label: 'Essay', coreMoodle: true }),
  ]);

  const VALID_TYPES = new Set(QUESTION_TYPES.map((t) => t.id));
  const QTYPE_LABELS = Object.freeze(Object.fromEntries(QUESTION_TYPES.map((t) => [t.id, t.label])));
  const QUESTION_TYPE_COUNT = QUESTION_TYPES.length;
  const CORE_MOODLE_TYPE_COUNT = QUESTION_TYPES.filter((t) => t.coreMoodle).length;

  // Addon question types are named "<addon id>:<type>" (Help → Addons). They are kept as they are, with their
  // card's `data`, even while the addon is off, so turning an addon off or on never loses its cards.
  const ADDON_TYPE_RE = /^[a-z][a-z0-9-]{1,39}:[a-z][a-z0-9-]{0,39}$/;
  const isAddonQuestionType = (type) => ADDON_TYPE_RE.test(String(type || ''));

  function normalizeQuestionType(rawType) {
    const t = String(rawType || 'flashcard').trim().toLowerCase();
    if (isAddonQuestionType(t)) return t;
    if (['multichoice', 'multiple_choice', 'choice', 'multichoiceset', 'calculatedmulti'].includes(t)) return 'mcq';
    if (t === 'true_false' || t === 'tf') return 'truefalse';
    if (t === 'short_answer' || t === 'fill') return 'shortanswer';
    if (t === 'numeric' || t === 'number') return 'numerical';
    if (['calculatedsimple', 'calculated_simple', 'formula'].includes(t)) return 'calculated';
    if (t === 'matching' || t === 'randomsamatch') return 'match';
    if (['multianswer', 'embedded', 'embedded_answers'].includes(t)) return 'cloze';
    if (['select_missing_words', 'missing_words', 'selectwords'].includes(t)) return 'gapselect';
    if (['drag_text', 'dragdrop_text', 'drag_and_drop_into_text'].includes(t)) return 'ddwtos';
    if (['order', 'sequence', 'sort'].includes(t)) return 'ordering';
    if (['drag_image', 'dragdrop_image', 'dd_image'].includes(t)) return 'ddimageortext';
    if (['drag_markers', 'dragdrop_markers', 'markers'].includes(t)) return 'ddmarker';
    if (t === 'open' || t === 'free_response') return 'essay';
    return VALID_TYPES.has(t) ? t : 'flashcard';
  }

  /** What a question is worth in Exam Mode: 1 unless the card says otherwise. */
  function cardWeight(card) {
    const n = Number(card?.weight);
    return Number.isFinite(n) && n > 0 ? Math.min(Math.round(n * 100) / 100, 100) : 1;
  }

  /** Marks over the graded items of an exam ([{ kind, weight }]). */
  function examMarks(items) {
    const sum = (kinds) => Math.round(items.filter((x) => kinds.includes(x.kind)).reduce((n, x) => n + cardWeight(x), 0) * 100) / 100;
    const earned = sum(['correct']);
    const total = sum(['correct', 'wrong']);
    return { earned, total, percent: total > 0 ? Math.round((earned / total) * 100) : 0 };
  }

  const api = Object.freeze({
    cardWeight,
    examMarks,
    QUESTION_TYPES,
    VALID_TYPES,
    QTYPE_LABELS,
    QUESTION_TYPE_COUNT,
    CORE_MOODLE_TYPE_COUNT,
    ADDON_TYPE_RE,
    isAddonQuestionType,
    normalizeQuestionType,
  });

  global.PolyKitQuestionTypes = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

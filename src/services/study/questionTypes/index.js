'use strict';

// Question-type vocabulary (valid types + alias normalization). Moved verbatim from studyDeckStore.js (Stage R4).
// K2 registers new types (e.g. coderunner) here and in dedup.js.

const VALID_TYPES = new Set([
  'flashcard',
  'mcq',
  'truefalse',
  'shortanswer',
  'numerical',
  'calculated',
  'match',
  'cloze',
  'gapselect',
  'ddwtos',
  'ordering',
  'ddimageortext',
  'ddmarker',
  'essay',
  'coderunner',
]);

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
  if (['code', 'programming', 'code_runner', 'coderunner_question'].includes(t)) return 'coderunner';
  return VALID_TYPES.has(t) ? t : 'flashcard';
}

module.exports = { VALID_TYPES, ADDON_TYPE_RE, isAddonQuestionType, normalizeQuestionType };

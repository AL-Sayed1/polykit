'use strict';

// CodeRunner (programming) question type seam for the study store (Stage K2).
// studyDeckStore.normalizeCard delegates here so the monolith does not grow.
//
// Stored shape (camelCase):
//   { language, codeTemplate: 'function'|'program', answerPreload, sampleAnswer,
//     testCases: [{ id, code, stdin, expected, hidden, mark, useAsExample }],
//     timeLimitSec, memoryLimitMb, compareMode: 'trim'|'exact', moodleCoderunnerType? }
// `function` template: the student's answer is followed by each test's `code` snippet (Moodle `*_function`,
// `python3`, `nodejs` …). `program` template: the answer is a whole program fed each test's `stdin`.

const crypto = require('crypto');
const { normalizeLanguageId, parseCoderunnerType } = require('../../../shared/codeLanguages');

const MAX_SOURCE_CHARS = 64 * 1024;
const MAX_TEST_CASES = 50;
const MAX_TEST_FIELD_CHARS = 16 * 1024;
const DEFAULT_TIME_LIMIT_SEC = 5;
const MAX_TIME_LIMIT_SEC = 20;

const CODERUNNER_EXPORT_FIELDS = Object.freeze([
  'language', 'codeTemplate', 'answerPreload', 'sampleAnswer', 'testCases',
  'timeLimitSec', 'memoryLimitMb', 'compareMode', 'moodleCoderunnerType',
]);

function pick(raw, ...keys) {
  for (const k of keys) {
    if (raw[k] !== undefined && raw[k] !== null) return raw[k];
  }
  return undefined;
}

function clipText(v, max) {
  const s = String(v ?? '').replace(/\r\n?/g, '\n');
  return s.length > max ? s.slice(0, max) : s;
}

function testId(raw, index) {
  const id = String(raw?.id || '').trim();
  if (/^[A-Za-z0-9_-]{1,40}$/.test(id)) return id;
  return `tc_${index + 1}_${crypto.randomBytes(3).toString('hex')}`;
}

function normalizeTestCases(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  return list.slice(0, MAX_TEST_CASES).map((t, i) => {
    const raw = t && typeof t === 'object' ? t : {};
    let id = testId(raw, i);
    while (seen.has(id)) id = `${id}_${i}`;
    seen.add(id);
    const markNum = Number(raw.mark);
    return {
      id,
      code: clipText(pick(raw, 'code', 'testcode', 'test_code') ?? '', MAX_TEST_FIELD_CHARS).replace(/\s+$/, ''),
      stdin: clipText(pick(raw, 'stdin', 'input') ?? '', MAX_TEST_FIELD_CHARS),
      expected: clipText(pick(raw, 'expected', 'expected_output', 'expectedOutput', 'output') ?? '', MAX_TEST_FIELD_CHARS),
      hidden: Boolean(raw.hidden),
      mark: Number.isFinite(markNum) && markNum > 0 ? Math.min(markNum, 100) : 1,
      useAsExample: Boolean(pick(raw, 'use_as_example', 'useAsExample')),
    };
  });
}

function normalizeCoderunnerFields(raw = {}) {
  const moodleType = String(pick(raw, 'moodle_coderunner_type', 'moodleCoderunnerType') || '').trim().toLowerCase();
  const fromMoodle = parseCoderunnerType(moodleType);
  const language = normalizeLanguageId(pick(raw, 'language', 'lang')) || fromMoodle.language || 'python3';
  const testCases = normalizeTestCases(pick(raw, 'test_cases', 'testCases', 'tests'));
  const rawTemplate = String(pick(raw, 'code_template', 'codeTemplate') || fromMoodle.codeTemplate || '').toLowerCase();
  const codeTemplate =
    rawTemplate === 'program' || rawTemplate === 'function'
      ? rawTemplate
      : testCases.some((t) => t.code.trim())
        ? 'function'
        : 'program';
  const limit = Number(pick(raw, 'time_limit_sec', 'timeLimitSec'));
  const mem = Number(pick(raw, 'memory_limit_mb', 'memoryLimitMb'));
  const compare = String(pick(raw, 'compare_mode', 'compareMode') || 'trim').toLowerCase();
  return {
    language,
    codeTemplate,
    answerPreload: clipText(pick(raw, 'answer_preload', 'answerPreload') ?? '', MAX_SOURCE_CHARS),
    sampleAnswer: clipText(pick(raw, 'sample_answer', 'sampleAnswer') ?? '', MAX_SOURCE_CHARS),
    testCases,
    timeLimitSec: Number.isFinite(limit) && limit > 0 ? Math.min(Math.max(1, Math.round(limit)), MAX_TIME_LIMIT_SEC) : DEFAULT_TIME_LIMIT_SEC,
    ...(Number.isFinite(mem) && mem > 0 ? { memoryLimitMb: Math.min(Math.round(mem), 4096) } : {}),
    compareMode: compare === 'exact' ? 'exact' : 'trim',
    ...(moodleType ? { moodleCoderunnerType: moodleType } : {}),
  };
}

// answerText fallback so legacy views (deck list, flashcard reveal) have something meaningful to show.
function coderunnerAnswerText(fields) {
  if (fields.sampleAnswer) return fields.sampleAnswer;
  const visible = (fields.testCases || []).filter((t) => !t.hidden && t.expected);
  if (!visible.length) return '';
  return visible
    .slice(0, 3)
    .map((t) => `${t.code || t.stdin || '(run)'} → ${t.expected}`)
    .join('\n');
}

// Dedup signature: language + test inputs (prompt is already part of the fingerprint core).
function coderunnerFingerprintSignature(card) {
  const tests = (card.testCases || [])
    .map((t) => `${String(t.code || '').replace(/\s+/g, ' ').trim()}<${String(t.stdin || '').trim()}`)
    .filter((s) => s !== '<')
    .sort()
    .join('|');
  return `lang=${card.language || ''}::tests=${tests}`;
}

function coderunnerHasAnswerKey(card) {
  return (card.testCases || []).some((t) => String(t.expected || '').trim()) || Boolean(String(card.sampleAnswer || '').trim());
}

// Copies CodeRunner data the existing card lacks (e.g. a later attempt review revealed the sample answer or
// more visible tests). Returns true when anything changed.
function mergeCoderunnerFields(existing, incoming) {
  if (existing.type !== 'coderunner' || incoming.type !== 'coderunner') return false;
  let changed = false;
  if (!existing.sampleAnswer && incoming.sampleAnswer) {
    existing.sampleAnswer = incoming.sampleAnswer;
    changed = true;
  }
  if (!existing.answerPreload && incoming.answerPreload) {
    existing.answerPreload = incoming.answerPreload;
    changed = true;
  }
  const have = new Set((existing.testCases || []).map((t) => `${t.code}\u0000${t.stdin}`));
  const extra = (incoming.testCases || []).filter((t) => !have.has(`${t.code}\u0000${t.stdin}`));
  if (extra.length) {
    existing.testCases = [...(existing.testCases || []), ...extra].slice(0, MAX_TEST_CASES);
    changed = true;
  }
  return changed;
}

module.exports = {
  CODERUNNER_EXPORT_FIELDS,
  MAX_SOURCE_CHARS,
  MAX_TEST_CASES,
  DEFAULT_TIME_LIMIT_SEC,
  MAX_TIME_LIMIT_SEC,
  normalizeCoderunnerFields,
  normalizeTestCases,
  coderunnerAnswerText,
  coderunnerFingerprintSignature,
  coderunnerHasAnswerKey,
  mergeCoderunnerFields,
};

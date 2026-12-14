'use strict';

// Moodle qtype_coderunner attempt-review parser (Stage K3).
//
// DOM markers recorded from a local Docker Moodle 5.0 + qtype_coderunner 5.10 review (synthetic quiz):
//   .que.coderunner                              question wrapper (behaviour class e.g. adaptive_adapted_for_coderunner)
//   .formulation > div.clearfix                  question text (CodeRunner does not use .qtext)
//   table.coderunnerexamples                     "For example" table; headers Test | Input | Result (columns vary)
//   input.answer_reset_btn[data-reload-text]     the answer preload (starter code)
//   textarea.coderunner-answer[name$="_answer"]  the student's last answer; data-lang="Python" (Ace display name)
//   table.coderunner-test-results                visible test results; headers Test | Input | Expected | Got
//   .rightanswer textarea[name$="_sampleanswer"] question author's solution (only when the review shows it)
//   .generalfeedback                             general feedback
// Hidden tests never appear in the review and are never invented here.

const { normalizeLanguageId } = require('../../../shared/codeLanguages');

function cellText($, el) {
  const $el = $(el);
  const pre = $el.find('pre').first();
  return String((pre.length ? pre.text() : $el.text()) || '').replace(/\r\n?/g, '\n').replace(/\s+$/, '');
}

// Reads a CodeRunner table into [{ code, stdin, expected }] keyed by header names.
function readTable($, $table, { expectedHeader }) {
  if (!$table || !$table.length) return [];
  const headers = [];
  $table.find('thead tr').first().children('th, td').each((i, th) => {
    headers[i] = String($(th).text() || '').trim().toLowerCase();
  });
  const col = (name) => headers.findIndex((h) => h === name);
  const iCode = col('test');
  const iStdin = col('input');
  const iExpected = col(expectedHeader);
  if (iExpected < 0) return [];
  const rows = [];
  $table.find('tbody tr').each((_, tr) => {
    const cells = $(tr).children('td, th').toArray();
    const expected = cells[iExpected] ? cellText($, cells[iExpected]) : '';
    if (!expected && !cells.length) return;
    rows.push({
      code: iCode >= 0 && cells[iCode] ? cellText($, cells[iCode]) : '',
      stdin: iStdin >= 0 && cells[iStdin] ? cellText($, cells[iStdin]) : '',
      expected,
    });
  });
  return rows;
}

function textareaValue($, selector) {
  const $ta = $(selector).first();
  if (!$ta.length) return '';
  return String($ta.text() || '').replace(/\r\n?/g, '\n').replace(/^\n/, '').replace(/\s+$/, '');
}

function parseCoderunnerQuestion(ctx) {
  const { $, slot, aid, rawType, feedback, rightAnswerRaw, extractCleanQuestionHtml, htmlToCleanText } = ctx;
  if (!$ || !$('textarea.coderunner-answer, table.coderunnerexamples, table.coderunner-test-results').length) return null;

  const $qtext = $('.qtext').length ? $('.qtext').first() : $('.formulation').first().children('div.clearfix').first();
  const promptHtml = $qtext.length && typeof extractCleanQuestionHtml === 'function' ? extractCleanQuestionHtml($qtext) : ctx.promptHtml || '';
  const prompt =
    ($qtext.length && typeof htmlToCleanText === 'function' ? htmlToCleanText($qtext.html() || '') : '') || String(ctx.basePrompt || '').trim();
  if (!prompt) return null;

  const $answer = $('textarea.coderunner-answer').filter((_, el) => /_answer$/.test(String($(el).attr('name') || ''))).first();
  const lang = normalizeLanguageId($answer.attr('data-lang') || $('textarea.coderunner-answer').first().attr('data-lang') || '') || 'python3';
  const answerPreload = String($('.answer_reset_btn').first().attr('data-reload-text') || '').replace(/\r\n?/g, '\n');
  const lastAnswer = $answer.length ? String($answer.text() || '').replace(/\r\n?/g, '\n').replace(/^\n/, '').replace(/\s+$/, '') : '';
  const sampleAnswer = textareaValue($, '.rightanswer textarea[name$="_sampleanswer"], .rightanswer textarea.coderunner-answer');

  const examples = readTable($, $('table.coderunnerexamples').first(), { expectedHeader: 'result' }).map((t) => ({ ...t, useAsExample: true }));
  const results = readTable($, $('table.coderunner-test-results').first(), { expectedHeader: 'expected' });
  const key = (t) => `${t.code}\u0000${t.stdin}`;
  const seen = new Set(examples.map(key));
  const extra = results.filter((t) => !seen.has(key(t)) && seen.add(key(t))).map((t) => ({ ...t, useAsExample: false }));
  const testCases = [...examples, ...extra].filter((t) => t.expected || t.code || t.stdin);
  if (!testCases.length && !sampleAnswer) return null;

  const general = $('.generalfeedback').length && typeof htmlToCleanText === 'function' ? htmlToCleanText($('.generalfeedback').html() || '') : '';
  return {
    type: 'coderunner',
    slot,
    prompt,
    ...(promptHtml ? { promptHtml } : {}),
    language: lang,
    codeTemplate: testCases.some((t) => t.code.trim()) ? 'function' : 'program',
    answerPreload,
    sampleAnswer,
    testCases,
    answerText: sampleAnswer,
    explanation: general || feedback || rightAnswerRaw || '',
    source: { kind: 'moodle_quiz', attemptId: aid, moodleType: rawType, ...(lastAnswer ? { lastAnswer } : {}) },
  };
}

module.exports = { parseCoderunnerQuestion, readTable };

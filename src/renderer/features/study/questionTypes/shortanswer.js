// Study Hub question type: short answer.
// Moved verbatim from studyQuestionWidgets.js renderQuestionWidget() (Stage R4, move only).
// Registered through PolyKitStudyWidgets.registerQuestionType; helpers arrive via `deps`.
(function attachStudyQuestionType_shortanswer(global) {
  'use strict';
  const widgets = global.PolyKitStudyWidgets || (typeof require === 'function' ? require('../../../studyQuestionWidgets.js') : null);
  if (!widgets || typeof widgets.registerQuestionType !== 'function') return;

  widgets.registerQuestionType(['shortanswer'], function render_shortanswer(q, deps) {
    const { stage, card, type, headerHtml, examAnswers, userAns, updateExamProgress, helpers } = q;
    const { isPractice, isExam, isReview } = q;
    const { recordSessionAccuracy, revealPracticeCard } = helpers || {};
    const { esc, hydrateMedia, checkTextMatch } = deps;
  if (isReview) {
    const val = String(userAns || '').trim();
    const accepted = (card.acceptedAnswers || []).filter(Boolean);
    const keys = accepted.length ? accepted : (card.answerText ? [card.answerText] : []);
    const ok = keys.length > 0 && checkTextMatch(val, keys, Boolean(card.caseSensitive));
    const cls = keys.length ? (ok ? 'is-correct' : 'is-wrong') : '';
    stage.innerHTML = `
      ${headerHtml}
      <input type="text" class="input study-inline-review-input ${cls}" disabled value="${esc(val)}" placeholder="No answer entered" />
    `;
    hydrateMedia(stage);
    return true;
  }
  if (isExam) {
    const curText = String(examAnswers?.get(card.id) || '');
    stage.innerHTML = `
      ${headerHtml}
      <input type="text" id="study-exam-text" class="input" value="${esc(curText)}" placeholder="Type your answer..." />
    `;
    hydrateMedia(stage);
    stage.querySelector('#study-exam-text')?.addEventListener('input', (e) => {
      examAnswers?.set(card.id, e.target.value);
      updateExamProgress?.();
    });
    return true;
  }
  stage.innerHTML = `
    ${headerHtml}
    <input type="text" id="study-short-input" class="input" placeholder="Type your answer and press Enter..." />
    <div id="study-q-feedback" class="hidden study-feedback-box"></div>
    <div class="wrap-flex" id="study-practice-reveal-wrap">
      <button type="button" class="btn btn-primary btn-sm" id="btn-study-check-short">Check Answer</button>
      <button type="button" class="btn btn-sm" id="btn-practice-reveal">Show Answer [Space]</button>
    </div>
  `;
  hydrateMedia(stage);
  const showShortResult = (checked) => {
    const rawVal = (stage.querySelector('#study-short-input')?.value || '').trim();
    const accepted = (card.acceptedAnswers || []).filter(Boolean);
    const keyList = accepted.length ? accepted : (card.answerText ? [card.answerText] : []);
    const fb = stage.querySelector('#study-q-feedback');
    fb?.classList.remove('hidden');
    stage.querySelector('#study-practice-reveal-wrap')?.classList.add('hidden');
    if (!keyList.length) {
      if (fb) fb.innerHTML = `<strong>Answer key not yet revealed by Moodle (ungraded attempt).</strong>${card.explanation ? `<div style="margin-top:4px; color:var(--text-secondary);">${esc(card.explanation)}</div>` : ''}`;
      revealPracticeCard?.(card, 3, { answer: rawVal });
      return;
    }
    const match = Boolean(checked && rawVal && checkTextMatch(rawVal, keyList, Boolean(card.caseSensitive)));
    if (fb) {
      fb.innerHTML = `<strong>${checked ? (match ? '✓ Matched!' : '✗ Compare Answer:') : 'Answer:'}</strong> ${esc(card.answerText || keyList.join(' / '))}${card.explanation ? `<div style="margin-top:4px; color:var(--text-secondary);">${esc(card.explanation)}</div>` : ''}`;
    }
    if (checked && rawVal) recordSessionAccuracy?.(match);
    revealPracticeCard?.(card, checked && rawVal ? (match ? 3 : 1) : 3, { answer: checked ? rawVal : '' });
  };
  stage.querySelector('#study-short-input')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); showShortResult(true); }
  });
  stage.querySelector('#btn-study-check-short')?.addEventListener('click', () => showShortResult(true));
  stage.querySelector('#btn-practice-reveal')?.addEventListener('click', () => showShortResult(false));
  return true;
  });
})(typeof window !== 'undefined' ? window : globalThis);

// Study Hub question type: numerical.
// Moved verbatim from studyQuestionWidgets.js renderQuestionWidget() (Stage R4, move only).
// Registered through PolyKitStudyWidgets.registerQuestionType; helpers arrive via `deps`.
(function attachStudyQuestionType_numerical(global) {
  'use strict';
  const widgets = global.PolyKitStudyWidgets || (typeof require === 'function' ? require('../../../studyQuestionWidgets.js') : null);
  if (!widgets || typeof widgets.registerQuestionType !== 'function') return;

  widgets.registerQuestionType(['numerical'], function render_numerical(q, deps) {
    const { stage, card, type, headerHtml, examAnswers, userAns, updateExamProgress, helpers } = q;
    const { isPractice, isExam, isReview } = q;
    const { recordSessionAccuracy, revealPracticeCard } = helpers || {};
    const { esc, hydrateMedia, evaluateFormula, checkNumericInput } = deps;
  const unitHint = card.unit ? `<span class="mono pill pill-neutral">Unit: ${esc(card.unit)}</span>` : '';
  if (isReview) {
    const val = String(userAns ?? '').trim();
    const expected = Number.isFinite(Number(card.numericAnswer)) ? Number(card.numericAnswer) : evaluateFormula(card.answerText || '');
    const hasKey = Number.isFinite(expected);
    const ok = hasKey && checkNumericInput(val, expected, card.tolerance ?? 0.01, card.unit).ok;
    const cls = hasKey ? (ok ? 'is-correct' : 'is-wrong') : '';
    stage.innerHTML = `
      ${headerHtml}
      <div class="row-flex" style="gap:8px; align-items:center;">
        <input type="text" class="input study-inline-review-input ${cls}" style="max-width:240px;" disabled value="${esc(val)}" placeholder="No answer entered" />
        ${unitHint}
      </div>
    `;
    hydrateMedia(stage);
    return true;
  }
  if (isExam) {
    const cur = String(examAnswers?.get(card.id) ?? '');
    stage.innerHTML = `
      ${headerHtml}
      <div class="row-flex" style="gap:8px; align-items:center;">
        <input type="number" step="any" id="study-exam-num" class="input" style="max-width:240px;" value="${esc(cur)}" placeholder="Enter number..." />
        ${unitHint}
      </div>
    `;
    hydrateMedia(stage);
    stage.querySelector('#study-exam-num')?.addEventListener('input', (e) => {
      examAnswers?.set(card.id, e.target.value);
      updateExamProgress?.();
    });
    return true;
  }
  stage.innerHTML = `
    ${headerHtml}
    <div class="row-flex" style="gap:8px; align-items:center;">
      <input type="number" step="any" id="study-num-input" class="input" style="max-width:240px;" placeholder="Enter number..." />
      ${unitHint}
    </div>
    <div id="study-q-feedback" class="hidden study-feedback-box"></div>
    <div class="wrap-flex" id="study-practice-reveal-wrap">
      <button type="button" class="btn btn-primary btn-sm" id="btn-study-check-num">Check Answer</button>
      <button type="button" class="btn btn-sm" id="btn-practice-reveal">Show Answer [Space]</button>
    </div>
  `;
  hydrateMedia(stage);
  const evalNum = (checked) => {
    const val = stage.querySelector('#study-num-input')?.value || '';
    const fb = stage.querySelector('#study-q-feedback');
    fb?.classList.remove('hidden');
    stage.querySelector('#study-practice-reveal-wrap')?.classList.add('hidden');
    const expected = Number.isFinite(Number(card.numericAnswer)) ? Number(card.numericAnswer) : evaluateFormula(card.answerText || '');
    if (!Number.isFinite(expected)) {
      if (fb) fb.innerHTML = `<strong>Answer:</strong> ${esc(card.answerText || 'Ungraded attempt')}`;
      revealPracticeCard?.(card, 3, { answer: val });
      return;
    }
    const tol = Number.isFinite(Number(card.tolerance)) ? Number(card.tolerance) : 0.01;
    const res = checkNumericInput(val, expected, tol, card.unit);
    const unitLabel = card.unit ? ` ${card.unit}` : '';
    if (fb) {
      fb.innerHTML = `<strong>${checked && val ? (res.ok ? '✓ Correct!' : '✗ Incorrect — Expected:') : 'Expected:'}</strong> ${expected}${esc(unitLabel)} <span class="mono" style="opacity:0.75;">(±${tol})</span>${card.explanation ? `<div style="margin-top:4px; color:var(--text-secondary);">${esc(card.explanation)}</div>` : ''}`;
    }
    if (checked && val) recordSessionAccuracy?.(res.ok);
    revealPracticeCard?.(card, checked && val ? (res.ok ? 3 : 1) : 3, { answer: checked ? val : '' });
  };
  stage.querySelector('#study-num-input')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); evalNum(true); }
  });
  stage.querySelector('#btn-study-check-num')?.addEventListener('click', () => evalNum(true));
  stage.querySelector('#btn-practice-reveal')?.addEventListener('click', () => evalNum(false));
  return true;
  });
})(typeof window !== 'undefined' ? window : globalThis);

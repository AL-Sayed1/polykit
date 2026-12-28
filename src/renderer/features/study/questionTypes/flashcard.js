// Study Hub question type: flashcard + essay (practice, exam, review).
// Moved verbatim from studyQuestionWidgets.js renderQuestionWidget() (Stage R4, move only).
// Registered through PolyKitStudyWidgets.registerQuestionType; helpers arrive via `deps`.
(function attachStudyQuestionType_flashcard(global) {
  'use strict';
  const widgets = global.PolyKitStudyWidgets || (typeof require === 'function' ? require('../../../studyQuestionWidgets.js') : null);
  if (!widgets || typeof widgets.registerQuestionType !== 'function') return;

  widgets.registerQuestionType(['flashcard','essay'], function render_flashcard(q, deps) {
    const { stage, card, type, headerHtml, examAnswers, userAns, updateExamProgress, helpers } = q;
    const { isPractice, isExam, isReview } = q;
    const { recordSessionAccuracy, revealPracticeCard } = helpers || {};
    const { esc, hydrateMedia } = deps;
  if (isReview) {
    const text = String(userAns || '').trim();
    stage.innerHTML = `
      ${headerHtml}
      <textarea class="textarea" rows="3" disabled placeholder="No response submitted">${esc(text)}</textarea>
    `;
    hydrateMedia(stage);
    return true;
  }
  if (isExam) {
    const curText = String(examAnswers?.get(card.id) || '');
    stage.innerHTML = `
      ${headerHtml}
      <textarea id="study-exam-text" class="textarea" rows="4" placeholder="Type your recalled answer before submitting the exam...">${esc(curText)}</textarea>
    `;
    hydrateMedia(stage);
    stage.querySelector('#study-exam-text')?.addEventListener('input', (e) => {
      examAnswers?.set(card.id, e.target.value);
      updateExamProgress?.();
    });
    return true;
  }
  if (type === 'flashcard') {
    stage.innerHTML = `
      ${headerHtml}
      <div class="study-flashcard-box" id="study-fc-box">
        <div style="font-size:12px; color:var(--text-tertiary);" id="study-fc-hint">Click card or press <kbd class="kbd">Space</kbd> to show answer</div>
        <div id="study-fc-answer" class="hidden" style="font-size:14.5px; line-height:1.58; white-space:pre-wrap;">${esc(card.answerText || (card.answerImage ? '' : 'No answer text provided.'))}</div>
        ${card.explanation ? `<div id="study-fc-expl" class="hidden" style="font-size:12px; color:var(--text-secondary); padding-top:6px; border-top:1px solid var(--border-hairline); white-space:pre-wrap;">${esc(card.explanation)}</div>` : ''}
      </div>
      <div id="study-practice-reveal-wrap">
        <button type="button" class="btn btn-primary btn-sm" id="btn-practice-reveal">Show Answer <span class="mono" style="opacity:0.75; margin-left:4px;">[Space]</span></button>
      </div>
    `;
    hydrateMedia(stage);
    const doReveal = () => {
      stage.querySelector('#study-fc-hint')?.classList.add('hidden');
      stage.querySelector('#study-fc-answer')?.classList.remove('hidden');
      stage.querySelector('#study-fc-expl')?.classList.remove('hidden');
      stage.querySelector('#study-practice-reveal-wrap')?.classList.add('hidden');
      revealPracticeCard?.(card, 3);
    };
    stage.querySelector('#study-fc-box')?.addEventListener('click', doReveal);
    stage.querySelector('#btn-practice-reveal')?.addEventListener('click', doReveal);
    return true;
  }
  // Practice essay
  stage.innerHTML = `
    ${headerHtml}
    <textarea id="study-essay-draft" class="textarea" rows="3" placeholder="Draft your explanation or outline key points before revealing the answer..."></textarea>
    <div id="study-q-feedback" class="hidden study-feedback-box" style="white-space:pre-wrap;"></div>
    <div class="wrap-flex" id="study-practice-reveal-wrap">
      <button type="button" class="btn btn-primary btn-sm" id="btn-practice-reveal">Show Model Answer [Space]</button>
    </div>
  `;
  hydrateMedia(stage);
  stage.querySelector('#btn-practice-reveal')?.addEventListener('click', () => {
    const fb = stage.querySelector('#study-q-feedback');
    if (fb) {
      fb.classList.remove('hidden');
      fb.textContent = `${card.answerText || ''}${card.explanation ? `\n\nFeedback: ${card.explanation}` : ''}`.trim() || (card.answerImage ? '' : 'Open-ended response.');
    }
    stage.querySelector('#study-practice-reveal-wrap')?.classList.add('hidden');
    revealPracticeCard?.(card, 3, { answer: stage.querySelector('#study-essay-draft')?.value || '' });
  });
  return true;
  });
})(typeof window !== 'undefined' ? window : globalThis);

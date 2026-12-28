// The question panel: one Study Hub card, asked, marked, rated and saved, inside any element. Addons mount it with
// api.study.mountQuestion (core/addons.js), so a game or a focus page asks questions exactly as Practice does. The
// panel, not the addon, saves the review, once, after the person rates the card.
(function attachPolyKitQuestionPanel(root) {
  'use strict';

  const Answers = root.PolyKitAnswerCheck || require('../../shared/answerCheck');
  const esc = (s) => (root.PolyKitEscape || require('../../shared/escape')).esc(s);
  const widgets = () => root.PolyKitStudyWidgets;
  const reviewed = new Set();

  /** The question's text and picture above its answer fields. Some types draw the text themselves. */
  function promptHtml(card) {
    const w = widgets();
    return `${w.shouldShowSeparatePrompt(card) ? w.renderCardPromptHtml(card) : ''}${w.renderPromptMediaTag(card)}`;
  }

  /** The four rating buttons with when each brings the card back. */
  function ratingBarHtml(preview, suggested = null) {
    return preview.map((p) => `
      <button type="button" class="study-fsrs-rate-btn ${Number(p.rating) === Number(suggested) ? 'is-suggested' : ''}" data-rating="${Number(p.rating)}">
        <div class="study-fsrs-rate-label">${esc(p.label)} <span class="mono study-fsrs-rate-key">[${Number(p.rating)}]</span></div>
        <div class="mono study-fsrs-rate-when">${esc(p.intervalLabel || '')}</div>
      </button>`).join('');
  }

  /** What an addon's own question type reported: a score, or only right or wrong. */
  function scoreAddonType(detail, accuracy) {
    const given = Number(detail?.score);
    const score = detail?.score != null && Number.isFinite(given) ? Math.min(1, Math.max(0, given)) : accuracy === null ? null : Number(accuracy);
    if (score === null) return { marking: 'self', answered: true, score: null, correct: null, parts: null, tag: '' };
    return { marking: 'auto', answered: true, score, correct: score === 1, parts: null, tag: score === 1 ? '' : score > 0 ? 'partly' : 'missed' };
  }

  const isField = (el) => Boolean(el) && (['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) || el.isContentEditable);

  /**
   * Shows a card in host. opts: { card, deckId, deckTitle, preview: [{ rating, label, intervalLabel }],
   * save(rating) -> Promise<{ success, message? }>, onAnswer?(result), onRated?({ ...result, rating }) }.
   * Returns { element, result(), focus(), close() }.
   */
  function mount(host, { card, deckId, deckTitle = '', preview, save, onAnswer, onRated }) {
    const doc = host.ownerDocument;
    const panel = doc.createElement('section');
    panel.className = 'study-question-panel selectable';
    panel.tabIndex = -1;
    panel.setAttribute('role', 'group');
    panel.setAttribute('aria-label', 'Study question');
    panel.innerHTML = `
      <div class="study-qp-question"></div>
      <div class="study-qp-mark hidden"></div>
      <div class="study-fsrs-rating-bar hidden" role="group" aria-label="How well did you know it?"></div>
      <div class="study-qp-status" role="status"></div>`;
    host.appendChild(panel);
    const [stage, mark, bar, status] = panel.children;

    let phase = 'asking'; // asking → confirming (a near miss) → rating → saving → done
    let accuracy = null;
    let result = null;
    let closed = false;

    const tell = (fn, value) => {
      if (typeof fn !== 'function') return;
      try {
        fn(structuredClone(value));
      } catch (err) {
        console.error('[question panel]', err);
      }
    };
    const suggested = () => (result.marking === 'self' && result.score === null) || result.score === 1 ? 3 : 1;

    function showRatings() {
      phase = 'rating';
      bar.innerHTML = ratingBarHtml(preview, suggested());
      bar.classList.remove('hidden');
      bar.scrollIntoView?.({ block: 'nearest' }); // a long answer must not leave the ratings below the fold
    }

    /** The person's own mark for an answer only they can judge. It stays optional: the rating alone is enough. */
    function markSelf(score, parts = null) {
      result = { ...result, score, correct: score === 1, parts, tag: score === 1 ? '' : score > 0 ? 'partly' : 'missed' };
      bar.innerHTML = ratingBarHtml(preview, suggested());
    }

    function offerSelfMark() {
      const points = Answers.getAnswerPoints(card);
      if (points.length) {
        mark.innerHTML = `<fieldset class="study-qp-points"><legend>Tick what your answer had</legend>${points.map((p) => `<label><input type="checkbox" /> <span>${esc(p)}</span></label>`).join('')}</fieldset>`;
        mark.addEventListener('change', () => {
          const right = mark.querySelectorAll('input:checked').length;
          if (phase === 'rating') markSelf(right / points.length, { right, wrong: 0, total: points.length });
        });
      } else if (card.type === 'essay') {
        mark.innerHTML = `<div class="study-qp-ask">Compared with the model answer, yours was</div>
          <div class="study-qp-choices">${[['0', 'Off'], ['0.5', 'Partly there'], ['1', 'All there']].map(([v, label]) => `<button type="button" class="btn btn-sm" data-self="${v}" aria-pressed="false">${label}</button>`).join('')}</div>`;
        mark.addEventListener('click', (e) => {
          const btn = e.target.closest('[data-self]');
          if (!btn || phase !== 'rating') return;
          mark.querySelectorAll('[data-self]').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
          markSelf(Number(btn.dataset.self));
        });
      } else return;
      mark.classList.remove('hidden');
    }

    /** The question itself says "incorrect"; this says how much of it still counted. */
    function sayPartlyRight({ right, wrong, total }) {
      mark.innerHTML = `<div class="study-qp-ask">Partly right: ${right} of ${total}${wrong ? `, less ${wrong} wrong` : ''}.</div>`;
      mark.classList.remove('hidden');
    }

    function answerShown() {
      tell(onAnswer, result);
      if (closed) return;
      if (result.marking === 'self') offerSelfMark();
      else if (result.parts && result.score > 0 && !result.correct) sayPartlyRight(result.parts);
      showRatings();
    }

    /** One letter off: the person says whether it was a typo, because only they know. */
    function askAboutTypo(near) {
      phase = 'confirming';
      mark.innerHTML = `<div class="study-qp-ask">You are one letter away from “${esc(near)}”. Was it a typo?</div>
        <div class="study-qp-choices"><button type="button" class="btn btn-sm" data-typo="yes">Typo, count it</button><button type="button" class="btn btn-sm" data-typo="no">No, I had it wrong</button></div>`;
      mark.classList.remove('hidden');
      mark.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-typo]');
        if (!btn || phase !== 'confirming') return;
        if (btn.dataset.typo === 'yes') result = { ...result, score: 1, correct: true, parts: { right: 1, wrong: 0, total: 1 }, tag: 'typo' };
        mark.classList.add('hidden');
        mark.textContent = '';
        answerShown();
        focus();
      });
    }

    // The widgets call this when the answer is on screen. Checking twice changes nothing.
    function reveal(_card, _suggested, detail) {
      if (phase !== 'asking' || closed) return;
      const { near, ...marked } = Answers.getMarking(card) === 'addon' ? scoreAddonType(detail, accuracy) : Answers.scoreAnswer(card, detail?.answer, { calc: detail?.calc });
      result = { type: card.type, ...marked };
      if (near) askAboutTypo(near);
      else answerShown();
      panel.focus({ preventScroll: true });
    }

    async function rate(rating) {
      if (phase !== 'rating' || closed) return;
      phase = 'saving';
      status.textContent = '';
      const res = await save(rating).catch((err) => ({ success: false, message: err?.message }));
      if (!res?.success) {
        phase = 'rating';
        status.textContent = res?.message || 'This review could not be saved. Rate the card again.';
        return;
      }
      phase = 'done';
      bar.querySelectorAll('.study-fsrs-rate-btn').forEach((b) => { b.disabled = true; });
      mark.querySelectorAll('input, button').forEach((el) => { el.disabled = true; });
      // An answer the person never marked: forgetting it is a miss, any other rating means they knew it.
      if (result.score === null) result = { ...result, score: rating === 1 ? 0 : 1, correct: rating !== 1, tag: rating === 1 ? 'missed' : '' };
      for (const fn of reviewed) fn({ deckId, cardId: card.id, rating });
      if (!closed) tell(onRated, { ...result, rating });
    }

    bar.addEventListener('click', (e) => {
      const btn = e.target.closest('.study-fsrs-rate-btn');
      if (btn) rate(Number(btn.dataset.rating));
    });

    function handleKey(e) {
      if (isField(e.target) && e.target.type !== 'checkbox') return false;
      const onButton = Boolean(e.target.closest('button, a, input'));
      if (phase === 'asking' && e.code === 'Space' && !onButton) {
        const show = stage.querySelector('#btn-practice-reveal') || stage.querySelector('#study-fc-box');
        show?.click();
        return Boolean(show);
      }
      if (phase === 'rating' && ['1', '2', '3', '4'].includes(e.key)) rate(Number(e.key));
      else if (phase === 'rating' && e.key === 'Enter' && !onButton && !e.repeat) rate(suggested());
      else return false;
      return true;
    }
    // The panel has the keyboard while it has the focus: what is typed into an answer never reaches a game or PolyKit
    // behind it. Escape, Tab and shortcuts with Ctrl, Alt or ⌘ still do.
    panel.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.key === 'Escape' || e.key === 'Tab') return;
      e.stopPropagation();
      if (handleKey(e)) e.preventDefault();
    });

    function focus() {
      const field = phase === 'asking' ? stage.querySelector('input:not([disabled]), textarea:not([disabled]), select:not([disabled])') : null;
      (field || panel).focus({ preventScroll: true });
    }
    function close() {
      closed = true;
      panel.remove();
    }

    const headerHtml = `<div class="study-qp-head"><span class="study-type-badge">${esc(widgets().QTYPE_LABELS[card.type] || card.type)}</span>${deckTitle ? `<span class="study-qp-deck">${esc(deckTitle)}</span>` : ''}</div>${promptHtml(card)}`;
    const drawn = widgets().renderQuestionWidget({
      stage,
      card,
      deckId,
      mode: 'practice',
      headerHtml,
      helpers: { recordSessionAccuracy: (ok) => { accuracy = Boolean(ok); }, revealPracticeCard: reveal },
    });
    if (!drawn) {
      close();
      throw new Error(`study.mountQuestion: no question type "${card.type}" is installed`);
    }
    return Object.freeze({ element: panel, result: () => (result ? structuredClone(result) : null), focus, close });
  }

  const api = {
    mount,
    promptHtml,
    ratingBarHtml,
    /** Runs fn({ deckId, cardId, rating }) after a panel saved a review. */
    onReviewed(fn) {
      reviewed.add(fn);
      return () => reviewed.delete(fn);
    },
  };
  root.PolyKitQuestionPanel = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

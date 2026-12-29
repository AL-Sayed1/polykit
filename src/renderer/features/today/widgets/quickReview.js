// Today widget: Quick Review. The next card of today's review, answered and rated on the card itself with PolyKit's own
// question panel (core/questionPanel.js), so it counts exactly as it does in the Study Hub.
(function attachPolyKitQuickReviewWidget(root) {
  'use strict';
  const TODAY_WIDGETS = root.PolyKitTodayWidgets?.getRegistry('today');
  if (!TODAY_WIDGETS) return;
  const Parts = root.PolyKitTodayCardParts;

  // Types that can be read and answered on a card. The rest (pictures, dragging, long answers) want the Study Hub's room.
  const FITS = ['flashcard', 'mcq', 'truefalse', 'shortanswer', 'numerical', 'calculated', 'cloze', 'gapselect'];

  function say(w, html) {
    w.panel?.close();
    w.panel = null;
    w.asked = '';
    const body = w.root.querySelector('.pk-review-body');
    if (body.innerHTML !== html) body.innerHTML = html;
  }

  /** Reads what is due and shows the next card. The one on show stays while it still waits for an answer. */
  async function load(w, { focus = false } = {}) {
    const study = w.polykit?.study;
    const run = (w.run = (w.run || 0) + 1);
    const [queueRes, statsRes] = await Promise.all([
      study?.buildQueue?.({ scope: 'all', mode: 'fsrs', cardTypes: FITS }).catch(() => null),
      study?.hubStats?.().catch(() => null),
    ]);
    if (run !== w.run || w.signal?.aborted || !queueRes?.success || !statsRes?.success) return;
    w.state.studyHubStats = statsRes.stats;
    const { items } = queueRes.queue;
    const waiting = Number(statsRes.stats.dueCount || 0) + Number(statsRes.stats.newCount || 0);
    w.root.querySelector('.pk-review-left').textContent = items.length ? `${items.length} left` : '';
    if (!statsRes.stats.totalCards) {
      say(w, Parts.emptyHtml('Cards you make wait here, one at a time, on the day they are due.', { label: 'New Deck', attr: 'data-review-new' }));
      return;
    }
    if (!items.length) {
      const done = Number(statsRes.stats.todayCounts?.reviewedToday || 0);
      say(w, waiting && !done
        ? Parts.emptyHtml('The cards waiting now need more room than this.', { label: 'Open Study Hub', attr: 'data-review-open' })
        : Parts.emptyHtml(done ? `All done for today: ${Parts.plural(done, 'card')}.` : 'Nothing to review today.', { label: 'Practice Anyway', attr: 'data-review-more', quiet: true }));
      return;
    }
    if (w.asked && w.panel && !w.panel.result() && items.some((c) => `${c.deckId}/${c.id}` === w.asked)) return;
    await ask(w, items[0], focus);
  }

  async function ask(w, card, focus) {
    const { study } = w.polykit;
    const run = w.run;
    const preview = await study.previewReview(card.deckId, card.id).catch(() => null);
    if (run !== w.run || w.signal?.aborted || !preview?.success) return;
    say(w, '');
    w.asked = `${card.deckId}/${card.id}`;
    const body = w.root.querySelector('.pk-review-body');
    body.scrollTop = 0;
    w.panel = root.PolyKitQuestionPanel.mount(body, {
      card,
      deckId: card.deckId,
      deckTitle: card.deckTitle,
      preview: preview.preview,
      save: (rating) => study.reviewCard(card.deckId, card.id, rating),
      onRated: () => load(w, { focus: w.root.contains(root.document.activeElement) }),
    });
    if (focus) w.panel.focus();
  }

  async function practice(w, queueMode) {
    w.features.shell.switchView('study');
    await w.features.studyHub.loadStudyHub();
    await w.features.studyHub.openStudyScope({ scope: 'all', mode: 'practice', queueMode });
  }

  TODAY_WIDGETS.registerWidget({
    id: 'quick-review',
    title: 'Quick Review',
    description: "Today's review, answered right here: one card at a time.",
    order: 57,
    multiple: true,
    single: true,
    fill: true,
    defaultSize: { w: 4, h: 8 },
    minSize: { w: 3, h: 6 },
    create(doc) {
      const card = doc.createElement('div');
      card.className = 'card pk-review';
      card.innerHTML = '<div class="section-heading"><span>Quick Review <small class="pk-review-left"></small></span><button type="button" class="btn btn-ghost btn-xs" data-review-open>Study Hub</button></div><div class="pk-review-body"></div>';
      return card;
    },
    mount(el, w) {
      el.addEventListener('click', (e) => {
        if (e.target.closest('[data-review-open]')) practice(w, 'due');
        else if (e.target.closest('[data-review-more]')) practice(w, 'all');
        else if (e.target.closest('[data-review-new]')) root.document.getElementById('btn-study-new-deck')?.click();
      }, { signal: w.signal });
      w.off = w.polykit?.study?.onChanged?.(() => { if (w.state.view === 'dashboard') load(w); });
      load(w);
    },
    onShow: (w) => load(w),
    unmount(w) {
      w.off?.();
      w.panel?.close();
    },
  });
})(typeof window !== 'undefined' ? window : globalThis);

// Today widget: Study Hub at a glance (cards due, today's progress, busiest decks) and a one-click review.
(function attachPolyKitStudyHubWidget(root) {
  'use strict';
  const TODAY_WIDGETS = root.PolyKitTodayWidgets?.getRegistry('today');
  if (!TODAY_WIDGETS) return;

  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

  async function load(w) {
    const res = await w.polykit?.study?.hubStats?.().catch(() => null);
    if (!res?.success) return;
    w.state.studyHubStats = res.stats;
    render(w);
  }

  function render(w) {
    const { esc } = w;
    const s = w.state.studyHubStats;
    const body = w.root.querySelector('.pk-study-body');
    const button = w.root.querySelector('[data-study="review"]');
    if (!s) {
      body.innerHTML = '<div class="pk-muted-text">Loading your decks…</div>';
      return;
    }
    const reviewed = Number(s.todayCounts?.reviewedToday || 0);
    const due = Number(s.dueCount || 0);
    const fresh = Number(s.newCount || 0);
    if (!s.totalCards) {
      body.innerHTML = '<div class="pk-muted-text">No study decks yet. Import a Moodle quiz or create a deck in Study Hub.</div>';
      button.textContent = 'Open Study Hub';
      return;
    }
    const decks = (s.decks || [])
      .filter((d) => d.priority !== 'paused' && (d.dueCount || d.newCount))
      .sort((a, b) => (b.dueCount - a.dueCount) || (b.newCount - a.newCount))
      .slice(0, 6);
    body.innerHTML = `
      <div class="pk-study-stats">
        <div><span class="pk-study-num mono">${due}</span><span class="pk-muted-text">due</span></div>
        <div><span class="pk-study-num mono">${fresh}</span><span class="pk-muted-text">new</span></div>
        <div><span class="pk-study-num mono">${reviewed}</span><span class="pk-muted-text">done today</span></div>
      </div>
      <div class="pk-list">${decks.length
        ? decks.map((d) => `<button type="button" class="pk-row" data-study-deck="${esc(d.id)}"><span class="pk-row-main">${esc(d.title)}</span><span class="pk-row-sub">${esc(d.courseCode || 'General')} · ${plural(Number(d.dueCount || 0), 'card')} due${d.newCount ? ` · ${Number(d.newCount)} new` : ''}</span></button>`).join('')
        : `<div class="pk-muted-text">All caught up across ${plural(Number(s.totalDecks || 0), 'deck')}.</div>`}</div>`;
    button.textContent = due ? `Review ${plural(due, 'card')}` : 'Practice';
  }

  async function open(w, deckId) {
    const { features, state } = w;
    features.shell.switchView('study');
    await features.studyHub.loadStudyHub();
    if (!state.studyHubStats?.totalCards) return;
    const due = Number(state.studyHubStats.dueCount || 0);
    if (deckId) await features.studyHub.openStudyScope({ scope: 'decks', deckIds: [deckId], mode: 'practice', queueMode: 'due' });
    else await features.studyHub.openStudyScope({ scope: 'all', mode: 'practice', queueMode: due ? 'due' : 'all' });
  }

  TODAY_WIDGETS.registerWidget({
    id: 'study-hub',
    title: 'Study Hub',
    description: 'Cards due today and a one-click review.',
    order: 155,
    multiple: true,
    single: true,
    defaultSize: { w: 4, h: 6 },
    minSize: { w: 3, h: 4 },
    create(doc) {
      const card = doc.createElement('div');
      card.className = 'card pk-study-widget';
      card.innerHTML = `<div class="section-heading"><span>Study Hub</span><button type="button" class="btn btn-primary btn-xs" data-study="review">Review</button></div><div class="pk-study-body"></div>`;
      return card;
    },
    mount(el, w) {
      el.addEventListener('click', (e) => {
        const deck = e.target.closest('[data-study-deck]');
        if (deck) open(w, deck.dataset.studyDeck);
        else if (e.target.closest('[data-study="review"]')) open(w, null);
      }, { signal: w.signal });
      w.stopListening = w.polykit?.study?.onChanged?.(() => load(w));
      render(w);
      load(w);
    },
    update: (_data, w) => render(w),
    onShow: (w) => load(w),
    unmount: (w) => w.stopListening?.(),
  });
})(typeof window !== 'undefined' ? window : globalThis);

// Today widget: Next Exam. How long until it, how much of its decks is learned, and one press to study what is not.
// An exam is a task marked as one; its decks are the linked ones, else those of its course.
(function attachPolyKitNextExamWidget(root) {
  'use strict';

  const Plan = root.PolyKitTaskPlan || require('../../../../shared/taskPlan');
  const Due = root.PolyKitDueDate || require('../../../../shared/dueDate');
  const Parts = root.PolyKitTodayCardParts || require('../cardParts');
  const MORE = 6;

  const codeOf = (text) => String(text || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

  /** The exams ahead, soonest first: [{ task, days, linked, decks, cards, fresh, due, ready, pace }].
   * `pace`: the cards not seen yet, shared out over the days before the exam, today included. */
  function exams({ tasks, decks = [], now = Date.now() }) {
    const today = Plan.dayOf(now);
    return tasks
      .filter((t) => t.isExam && !t.completed && t.dueDate && Due.at(t) >= now)
      .sort((a, b) => Due.at(a) - Due.at(b))
      .map((task) => {
        const chosen = decks.filter((d) => (task.linkedDeckIds || []).includes(d.id));
        const code = codeOf(task.courseCode);
        const its = chosen.length ? chosen : decks.filter((d) => code && codeOf(d.courseCode) === code);
        const sum = (key) => its.reduce((n, d) => n + (Number(d[key]) || 0), 0);
        const [cards, fresh, due] = [sum('cardCount'), sum('newCount'), sum('dueCount')];
        const days = Plan.daysBetween(today, task.dueDate);
        return { task, days, linked: chosen.length > 0, decks: its, cards, fresh, due, ready: Math.max(0, cards - fresh - due), pace: fresh && days > 1 ? Math.ceil(fresh / days) : 0 };
      });
  }

  const api = { exams };
  root.PolyKitNextExam = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;

  const TODAY_WIDGETS = root.PolyKitTodayWidgets?.getRegistry('today');
  if (!TODAY_WIDGETS || !root.document) return;

  const dayLabel = (task) => [new Date(`${task.dueDate}T12:00:00`).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' }), task.dueTime].filter(Boolean).join(' · ');
  const inDays = (days) => (days <= 0 ? 'Today' : days === 1 ? 'Tomorrow' : `${days} days`);

  function firstHtml(x, esc) {
    const { task } = x;
    const left = x.fresh + x.due;
    const share = (n) => `${x.cards ? (n / x.cards) * 100 : 0}%`;
    const big = x.days > 1 ? `<b>${x.days}</b><span>days</span>` : `<b class="is-word">${inDays(x.days)}</b>`;
    const deck = x.cards
      ? `<div class="pk-exam-bar" role="img" aria-label="${x.ready} of ${x.cards} cards ready"><i class="is-ready" style="width:${share(x.ready)}"></i><i class="is-due" style="width:${share(x.due)}"></i></div>
        <p class="pk-exam-said">${x.ready} of ${Parts.plural(x.cards, 'card')} ready${x.pace ? `<span title="${Parts.plural(x.fresh, 'card')} you have not seen yet, shared out over the ${x.days} days before the exam">${x.pace} new a day to see them all</span>` : ''}</p>`
      : `<p class="pk-exam-said">${x.decks.length ? 'Its deck has no cards yet.' : 'Link a deck to see how ready its cards are.'}</p>`;
    const button = x.cards
      ? `<button type="button" class="btn btn-primary btn-sm" data-exam-study="${esc(task.id)}">${left ? `Study ${Parts.plural(left, 'card')}` : 'Practice'}</button>`
      : `<button type="button" class="btn btn-sm" data-t-open="${esc(task.id)}">Link a deck</button>`;
    return `<div class="pk-exam-first">
      <div class="pk-exam-count">${big}</div>
      <button type="button" class="pk-exam-name" data-t-open="${esc(task.id)}"><strong dir="auto">${esc(task.title)}</strong><small>${esc([task.courseCode, dayLabel(task)].filter(Boolean).join(' · '))}</small></button>
      <div class="pk-exam-ready">${deck}</div>
      <div class="pk-exam-do">${button}</div>
    </div>`;
  }

  function render(w) {
    const { esc } = w;
    const list = exams({ tasks: w.features.tasks.model.all(), decks: w.state.studyHubStats?.decks || [] });
    const [first, ...rest] = list;
    const body = w.root.querySelector('.pk-exam-body');
    const next = !first
      ? Parts.emptyHtml('Add your next exam to count down to it and see how ready its cards are.', { label: 'Add Exam', attr: 'data-exam-add', quiet: true })
      : firstHtml(first, esc) + (rest.length ? `<div class="pk-exam-rest"><h4 class="pk-day-title">After that</h4>${rest.slice(0, MORE).map((x) => `<button type="button" class="pk-exam-next" data-t-open="${esc(x.task.id)}"><span dir="auto">${esc(x.task.title)}</span><small>${esc(inDays(x.days))}</small></button>`).join('')}</div>` : '');
    w.root.classList.toggle('has-more', rest.length > 0);
    w.root.querySelector('.section-heading [data-exam-add]').hidden = !first;
    if (body.dataset.html === next) return;
    body.dataset.html = next;
    body.innerHTML = next;
  }

  async function load(w) {
    const res = await w.polykit?.study?.hubStats?.().catch(() => null);
    if (res?.success) w.state.studyHubStats = res.stats;
    if (!w.signal?.aborted) render(w);
  }

  async function study(w, taskId) {
    const exam = exams({ tasks: w.features.tasks.model.all(), decks: w.state.studyHubStats?.decks || [] }).find((x) => x.task.id === taskId);
    if (!exam) return;
    w.features.shell.switchView('study');
    await w.features.studyHub.loadStudyHub();
    await w.features.studyHub.openStudyScope({ scope: 'decks', deckIds: exam.decks.map((d) => d.id), mode: 'practice', queueMode: exam.due + exam.fresh ? 'due' : 'all' });
  }

  TODAY_WIDGETS.registerWidget({
    id: 'next-exam',
    title: 'Next Exam',
    description: 'Days until your next exam, how ready its cards are, and a button to study them.',
    order: 56,
    multiple: true,
    single: true,
    fill: true,
    defaultSize: { w: 4, h: 5 },
    minSize: { w: 3, h: 4 },
    create(doc) {
      const card = doc.createElement('div');
      card.className = 'card pk-exam';
      card.innerHTML = '<div class="section-heading"><span>Next Exam</span><button type="button" class="btn btn-ghost btn-xs" data-exam-add hidden>Add</button></div><div class="pk-exam-body"></div>';
      return card;
    },
    mount(el, w) {
      const { openTask, openTaskDraftSheet } = w.features.tasks;
      el.addEventListener('click', (e) => {
        const open = e.target.closest('[data-t-open]');
        const go = e.target.closest('[data-exam-study]');
        if (open) openTask(open.dataset.tOpen);
        else if (go) study(w, go.dataset.examStudy);
        else if (e.target.closest('[data-exam-add]')) openTaskDraftSheet({ isExam: true });
      }, { signal: w.signal });
      w.off = [w.polykit?.study?.onChanged?.(() => load(w)), root.PolyKitQuestionPanel?.onReviewed?.(() => load(w))];
      render(w);
      load(w);
    },
    update: (_data, w) => render(w),
    onShow: (w) => load(w),
    unmount: (w) => w.off?.forEach((off) => off?.()),
  });
})(typeof window !== 'undefined' ? window : globalThis);

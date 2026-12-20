// PolyKit renderer feature: Study Hub Overview, the command center: today's review goal and streak,
// the exams and deadlines ahead, today's journal, recent pages and mastery by course.
// Everything is read from what is already saved; nothing is fetched from a portal.
(function attachPolyKitFeatureNotebookOverview(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../core/features.js');

  const DAY = 86400000;
  const DEADLINE_DAYS = 30;
  const EXAM_DAYS = 120;
  const RADAR_LIMIT = 12;
  const JOURNAL_LINES = 6;
  const RADAR_SHOWN = 6;
  const COURSE_DECKS = 3;
  const MILESTONES = [3, 7, 14, 30, 60, 100, 365];

  /** Today's goal: what was reviewed plus what is still waiting within the daily limits. */
  function goalOf(stats = {}) {
    const today = stats.todayCounts || {};
    const limits = stats.limits || {};
    const reviewed = Number(today.reviewedToday || 0);
    const learning = Number(stats.learningCount || 0);
    const due = Math.max(0, Number(stats.dueCount || 0) - learning);
    const fresh = Number(stats.newCount || 0);
    const left = (limit, used, fallback) => Math.max(0, Number(limit ?? fallback) - used);
    const reviews = Math.min(due + learning, left(limits.daily_review_limit, reviewed, 200));
    const news = Math.min(fresh, left(limits.daily_new_limit, Number(today.newToday || 0), 20));
    const remaining = reviews + news;
    const target = reviewed + remaining;
    return { reviewed, learning, due, fresh, remaining, target, percent: target ? Math.round((reviewed / target) * 100) : 0 };
  }

  /** The badge a streak has earned and the next one: { reached, next, toGo }. */
  function streakMilestone(days = 0) {
    const next = MILESTONES.find((m) => m > days) || null;
    return { reached: [...MILESTONES].reverse().find((m) => m <= days) || null, next, toGo: next ? next - days : 0 };
  }

  /** Radar items under Today, This week and Later; empty groups are left out. */
  function timelineGroups(items = []) {
    return [
      ['Today', items.filter((i) => i.days <= 0)],
      ['This week', items.filter((i) => i.days > 0 && i.days <= 7)],
      ['Later', items.filter((i) => i.days > 7)],
    ].filter(([, list]) => list.length).map(([label, list]) => ({ label, items: list }));
  }

  /** How long ago a page changed, in a few characters. */
  function ago(iso, now = Date.now()) {
    const minutes = Math.floor((now - Date.parse(iso)) / 60000);
    if (!(minutes >= 1)) return 'just now';
    if (minutes < 60) return `${minutes}m ago`;
    return minutes < 1440 ? `${Math.floor(minutes / 60)}h ago` : `${Math.floor(minutes / 1440)}d ago`;
  }

  /**
   * Exams (tasks), quizzes and assignments ahead, soonest first, each with the deck and notebook that
   * help prepare for it: the exam's linked deck, else the one for its course or of the same name.
   */
  function radarItems({ assignments = [], quizzes = [], tasks = [], decks = [], notebooks = [], now = Date.now(), codeOf }) {
    const midnight = (ms) => new Date(ms).setHours(0, 0, 0, 0);
    const upcoming = (due, days) => Number.isFinite(due) && due >= now && due <= now + days * DAY;
    const code = (text) => codeOf(text) || '';
    const items = [
      ...tasks
        .filter((t) => t.isExam && !t.completed && t.dueDate)
        .map((t) => ({
          kind: 'Exam',
          title: t.title,
          code: code(t.courseCode || t.course || t.title),
          due: Date.parse(`${t.dueDate}T${/^\d{2}:\d{2}$/.test(t.dueTime || '') ? t.dueTime : '23:59'}:00`),
          linked: t.linkedDeckIds || [],
        }))
        .filter((i) => upcoming(i.due, EXAM_DAYS)),
      ...quizzes
        .map((q) => ({ kind: 'Quiz', title: q.name, code: code(q.course_shortname), due: Number(q.timeclose) * 1000 }))
        .filter((i) => i.due > 0 && upcoming(i.due, DEADLINE_DAYS)),
      ...assignments
        .map((a) => ({ kind: 'Assignment', title: a.name, code: code(a.course_shortname), due: Number(a.duedate) * 1000 }))
        .filter((i) => i.due > 0 && upcoming(i.due, DEADLINE_DAYS)),
    ];
    const waiting = (d) => (d.dueCount || 0) + (d.newCount || 0);
    return items
      .sort((a, b) => a.due - b.due)
      .slice(0, RADAR_LIMIT)
      .map(({ linked = [], ...item }) => {
        const deck = decks.find((d) => linked.includes(d.id))
          || decks.filter((d) => item.code && code(d.courseCode) === item.code).sort((a, b) => waiting(b) - waiting(a))[0]
          || decks.find((d) => d.title === item.title);
        const book = notebooks.find((n) => item.code && code(n.courseCode || n.title) === item.code);
        return {
          ...item,
          // Calendar days, so "Tomorrow" means tomorrow at any hour.
          days: Math.round((midnight(item.due) - midnight(now)) / DAY),
          deckId: deck?.id || null,
          deckTitle: deck?.title || '',
          notebookId: book?.id || null,
        };
      });
  }

  /** Decks grouped by course; the course with most waiting comes first. */
  function masteryByCourse(decks = []) {
    const courses = new Map();
    for (const deck of decks) {
      const code = deck.courseCode || 'GENERAL';
      const course = courses.get(code) || { code, due: 0, fresh: 0, cards: 0, mastered: 0, decks: [] };
      if (deck.priority !== 'paused') {
        course.due += deck.dueCount || 0;
        course.fresh += deck.newCount || 0;
      }
      course.cards += deck.cardCount || 0;
      course.mastered += deck.masteredCount || 0;
      course.decks.push(deck);
      courses.set(code, course);
    }
    return [...courses.values()].sort((a, b) => (b.due - a.due) || (b.fresh - a.fresh) || a.code.localeCompare(b.code));
  }

  /** A journal line as prose: no anchors, list markers or recall syntax. */
  const journalLine = (line) => line
    .replace(/[ \t]*\^b-[0-9a-z]{6,12}[ \t]*$/, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\{\{(?:c\d+::)?([^{}]+?)\}\}/g, '$1')
    .replace(/[ \t](::|>>)[ \t]/, ' → ')
    .replace(/^\s*(?:#{1,6}|[-*+]|>)\s+/, '')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/[*_`]{1,2}/g, '')
    .trim();

  const factory = pkRegistry.define('notebookOverview', function createNotebookOverviewFeature(appCtx) {
    const { polykit, $, esc } = appCtx;
    const features = () => appCtx.features;
    let latest = 0;
    let ahead = [];
    let decksShown = [];
    let showAll = false;
    const openCourses = new Set();
    const set = (id, value) => {
      const el = $(id);
      if (el) el.textContent = String(value);
    };
    const fill = (id, html) => {
      const el = $(id);
      if (el) el.innerHTML = html;
    };
    const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
    /** A button that presses another one: creating always goes through the existing sheets. */
    const press = (id, label) => `<button type="button" class="btn btn-sm" data-press="${id}">${label}</button>`;
    const ring = (percent, label) => `
      <div class="pk-ov-ring" role="img" aria-label="${esc(label)}">
        <svg viewBox="0 0 36 36" aria-hidden="true"><circle class="pk-ov-ring-track" cx="18" cy="18" r="15.9155"></circle><circle class="pk-ov-ring-fill" cx="18" cy="18" r="15.9155" stroke-dasharray="${percent} 100"></circle></svg>
        <div class="pk-ov-ring-text"><strong class="mono">${percent}%</strong></div>
      </div>`;

    function spark(days = []) {
      const top = Math.max(1, ...days.map((d) => d.count));
      const date = (day) => new Date(`${day}T12:00:00`);
      const named = (day) => date(day).toLocaleDateString('en-GB', { weekday: 'long' });
      fill('ov-spark', days.map((d, i) => `
        <div class="pk-ov-day${i === days.length - 1 ? ' is-today' : ''}" title="${esc(`${named(d.day)}: ${plural(d.count, 'card')}`)}">
          <span class="pk-ov-day-track"><span class="pk-ov-day-fill" data-share="${d.count / top}"></span></span>
          <span class="pk-ov-day-name">${esc(date(d.day).toLocaleDateString('en-GB', { weekday: 'narrow' }))}</span>
        </div>`).join(''));
      $('ov-spark')?.querySelectorAll('[data-share]').forEach((el) => el.style.setProperty('--share', el.dataset.share));
      $('ov-spark')?.setAttribute('aria-label', `Cards reviewed, last 7 days: ${days.map((d) => `${named(d.day)} ${d.count}`).join(', ')}`);
    }

    function hero(data) {
      const goal = goalOf(data);
      const streak = Number(data.todayCounts?.streakDays || 0);
      const badge = streakMilestone(streak);
      set('ov-reviewed', goal.reviewed);
      set('ov-goal', goal.target ? `of ${goal.target} today` : 'reviewed');
      $('ov-ring')?.setAttribute('stroke-dasharray', `${goal.percent} 100`);
      for (const [name, count] of [['new', goal.fresh], ['learning', goal.learning], ['due', goal.due]]) {
        set(`ov-${name}`, count);
        $(`ov-bar-${name}`)?.style.setProperty('flex-grow', String(count));
      }
      set('ov-review-hint', goal.remaining
        ? `${plural(goal.remaining, 'card')} left in today's goal across ${plural(data.totalDecks || 0, 'deck')}.${goal.remaining < goal.fresh + goal.learning + goal.due ? ' Daily limits apply.' : ''}`
        : goal.reviewed ? 'All caught up for today.' : 'Nothing is due right now.');
      const start = $('ov-start');
      if (start) {
        start.dataset.waiting = String(goal.remaining);
        start.textContent = goal.remaining ? `Start Daily Review (${plural(goal.remaining, 'card')})` : 'Browse decks';
      }
      set('ov-streak', `${streak}d`);
      set('ov-streak-next', badge.next ? `${plural(badge.toGo, 'day')} to the ${badge.next}-day badge` : 'Every badge earned');
      $('ov-streak-badge')?.classList.toggle('is-earned', Boolean(badge.reached));
      spark(data.todayCounts?.lastDays || []);
    }

    function mastery(decks = decksShown) {
      decksShown = decks;
      const percent = (mastered, cards) => (cards ? Math.round(((mastered || 0) / cards) * 100) : 0);
      fill('ov-mastery', masteryByCourse(decks).map((course) => {
        const open = openCourses.has(course.code);
        const more = course.decks.length - COURSE_DECKS;
        const share = percent(course.mastered, course.cards);
        return `
        <div class="pk-ov-course">
          <div class="pk-ov-course-head">
            ${ring(share, `${course.code}: ${share}% mastered`)}
            <div class="pk-ov-deck-main"><strong class="pk-ov-deck-title" dir="auto">${esc(course.code)}</strong><span class="pk-ov-meta">${course.due} due · ${course.fresh} new</span></div>
            <button type="button" class="btn btn-sm" data-course="${esc(course.code)}" ${course.cards ? '' : 'disabled'}>Study</button>
          </div>
          ${course.decks.slice(0, open ? undefined : COURSE_DECKS).map((d) => `
            <button type="button" class="pk-ov-deck" data-study="${esc(d.id)}" ${d.cardCount ? '' : 'disabled'}>
              <span class="pk-ov-deck-title" dir="auto">${esc(d.title)}</span>
              <span class="pk-ov-meta">${percent(d.masteredCount, d.cardCount)}%</span>
            </button>`).join('')}
          ${more > 0 ? `<button type="button" class="btn btn-xs btn-ghost" data-more-decks="${esc(course.code)}" aria-expanded="${open}">${open ? 'Show fewer' : `${more} more`}</button>` : ''}
        </div>`;
      }).join('') || `<div class="pk-ov-empty" data-surface-host="study.overview.empty" data-surface-style="button"><p class="pk-nb-hint">No decks yet. Create one, or import questions with an LMS addon.</p>${press('btn-study-new-deck', 'New Deck')}</div>`);
      const emptyHost = $('ov-mastery')?.querySelector('[data-surface-host="study.overview.empty"]');
      if (emptyHost && pkRoot.PolyKitSurfaceActions?.renderInto) {
        pkRoot.PolyKitSurfaceActions.renderInto(emptyHost, 'study.overview.empty', {
          style: 'button',
          data: { state: appCtx.state },
        });
      }
    }

    /** Nothing queued: what belongs here, and the two ways to fill it. */
    function radarEmpty() {
      return `
        <div class="pk-ov-none">
          <span class="pk-ov-none-icon">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2.5"></rect><path d="M3 10h18M8 3v4M16 3v4"></path><circle cx="12" cy="15.5" r="2.5"></circle></svg>
          </span>
          <strong>No upcoming exams or quizzes</strong>
          <p class="pk-nb-hint">Exam tasks and connected LMS deadlines appear here.</p>
          <div class="pk-ov-none-actions">
            <button type="button" class="btn btn-sm btn-primary" data-add-exam>+ Add Exam Task</button>
          </div>
        </div>`;
    }

    /** Signed in, a sync brings the deadlines here; signed out, Moodle is where to sign in. */
    async function moodle() {
      if (!appCtx.state?.moodleAuth) {
        appCtx.api.switchView('moodle');
        return;
      }
      await appCtx.api.triggerManualSync();
      await render();
    }

    function radar() {
      const when = (days) => (days <= 0 ? 'Today' : days === 1 ? 'Tomorrow' : `${days} days`);
      const event = (i) => `
        <div class="pk-ov-event${i.days <= 2 ? ' is-soon' : ''}">
          <span class="pk-ov-when mono">${when(i.days)}</span>
          <div class="pk-ov-deck-main">
            <span class="pk-ov-deck-title" dir="auto">${esc(i.title)}</span>
            <span class="pk-ov-meta">${esc([i.kind, i.code, i.deckTitle].filter(Boolean).join(' · '))}</span>
          </div>
          <div class="pk-ov-links">
            ${i.deckId ? `<button type="button" class="btn btn-sm" data-study="${esc(i.deckId)}">Study</button>` : ''}
            ${!i.deckId && i.kind !== 'Assignment' ? `<button type="button" class="btn btn-sm" data-make="${ahead.indexOf(i)}">Make a deck</button>` : ''}
            ${i.notebookId ? `<button type="button" class="btn btn-sm btn-ghost" data-notebook="${esc(i.notebookId)}">Notes</button>` : ''}
          </div>
        </div>`;
      const groups = timelineGroups(showAll ? ahead : ahead.slice(0, RADAR_SHOWN))
        .map((group) => `<h4 class="pk-ov-group">${group.label}</h4>${group.items.map(event).join('')}`).join('');
      const toggle = ahead.length > RADAR_SHOWN
        ? `<button type="button" class="btn btn-xs btn-ghost" data-show-all aria-expanded="${showAll}">${showAll ? 'Show fewer' : `Show all ${ahead.length}`}</button>`
        : '';
      fill('ov-radar', `${groups}${toggle}` || radarEmpty());
    }

    /** The deck sheet, filled in for an exam or quiz. Nothing is made until it is saved. */
    function makeDeck(item) {
      if (!item) return;
      $('btn-study-new-deck')?.click();
      $('sdeck-title').value = item.title.slice(0, 120);
      if (!item.code) return;
      const select = $('sdeck-course-select');
      const known = [...select.options].some((o) => o.value === item.code);
      select.value = known ? item.code : '__CUSTOM__';
      select.dispatchEvent(new Event('change'));
      if (!known) $('sdeck-course-custom').value = item.code;
      $('sdeck-title').focus();
    }

    function journal(markdown) {
      const lines = String(markdown || '').split('\n').map(journalLine).filter(Boolean).slice(-JOURNAL_LINES);
      fill('ov-journal', lines.length
        ? lines.map((l) => `<span class="pk-ov-line" dir="auto">${esc(l)}</span>`).join('')
        : '<span class="pk-nb-hint">Nothing written today. Add a line above, or open the journal.</span>');
    }

    function recent() {
      const tree = features().notebookTree;
      const pages = [...tree.pages()].sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))).slice(0, 6);
      fill('ov-recent', pages.length
        ? pages.map((p) => `<li><button type="button" class="pk-nb-ref" data-open-page="${esc(p.id)}"><strong dir="auto">${esc(p.title)}</strong><span>${esc(tree.node(p.parentId)?.title || 'Unfiled')} · ${ago(p.updatedAt)}</span></button></li>`).join('')
        : `<li class="pk-ov-empty"><span class="pk-nb-hint">Your pages show up here.</span>${press('ribbon-new-note', 'New Page')}</li>`);
    }

    async function render() {
      const run = (latest += 1);
      const quiet = (request) => Promise.resolve(request).catch(() => null);
      const [statsRes, savedRes, tasksRes, journalRes] = await Promise.all([
        quiet(polykit?.study?.hubStats()),
        quiet(polykit?.moodle?.cached?.()),
        quiet(polykit?.tasks?.getState?.()),
        quiet(polykit?.notebook?.readJournal({})),
        quiet(features().notebookTree.refresh()),
      ]);
      // A newer render has the fresher answers.
      if (run !== latest) return;
      const decks = statsRes?.stats?.decks || [];
      const saved = savedRes?.data || {};
      const model = features().notebookTree.model();
      hero(statsRes?.stats || {});
      mastery(decks);
      ahead = radarItems({
        assignments: saved.dashboard?.upcoming_assignments || [],
        quizzes: Array.isArray(saved.quizzes) ? saved.quizzes : saved.quizzes?.quizzes || [],
        tasks: tasksRes?.todos || tasksRes?.state?.todos || [],
        decks,
        notebooks: [...(model?.byId?.values() || [])].filter((n) => n.kind === 'notebook'),
        codeOf: pkRoot.PolyKitNotebookTree.courseCodeOf,
      });
      radar();
      journal(journalRes?.journal?.markdown);
      recent();
    }

    function study(scope) {
      const open = () => appCtx.api.openStudyScope({ mode: 'practice', queueMode: 'all', ...scope });
      features().notebook.show('practice');
      // A running exam asks before it is left.
      if (!appCtx.api.FEAT.studyGuards.leaveExamGuard(open)) open();
    }

    $('study-section-overview')?.addEventListener('click', (e) => {
      const hit = (name) => e.target.closest(`[data-${name}]`);
      if (hit('study')) study({ scope: 'deck', deckId: hit('study').dataset.study });
      else if (hit('course')) study({ scope: 'course', courseCode: hit('course').dataset.course });
      else if (hit('make')) makeDeck(ahead[Number(hit('make').dataset.make)]);
      else if (hit('press')) $(hit('press').dataset.press)?.click();
      else if (hit('add-exam')) features().tasks.openTaskDraftSheet({ isExam: true });
      else if (hit('moodle')) moodle();
      else if (hit('show-all')) {
        showAll = !showAll;
        radar();
      } else if (hit('more-decks')) {
        const code = hit('more-decks').dataset.moreDecks;
        if (!openCourses.delete(code)) openCourses.add(code);
        mastery();
      } else if (hit('notebook')) {
        const id = hit('notebook').dataset.notebook;
        features().notebook.show('notes');
        features().notebookTree.open(id);
      } else if (hit('open-page')) features().notebook.openDoc({ kind: 'page', id: hit('open-page').dataset.openPage });
    });
    $('ov-start')?.addEventListener('click', (e) => {
      if (Number(e.currentTarget.dataset.waiting)) $('ribbon-daily-review')?.click();
      else features().notebook.show('practice');
    });
    // A deck or exam made from here shows up as soon as its sheet closes.
    for (const id of ['study-deck-sheet', 'task-create-sheet']) {
      const sheet = $(id);
      if (!sheet || !pkRoot.MutationObserver) continue;
      new pkRoot.MutationObserver(() => {
        if (sheet.classList.contains('hidden') && !$('study-section-overview')?.classList.contains('hidden')) render();
      }).observe(sheet, { attributes: true, attributeFilter: ['class'] });
    }
    $('ov-journal')?.addEventListener('click', () => features().notebook.openDoc({ kind: 'journal', id: null }));
    $('ov-open-practice')?.addEventListener('click', () => features().notebook.show('practice'));
    $('ov-open-notes')?.addEventListener('click', () => features().notebook.show('notes'));
    $('ov-capture')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = $('ov-capture-input');
      if (!(await features().notebookCapture.capture(input.value))) return;
      input.value = '';
      render();
    });
    pkRoot.PolyKitAddonSlots?.onChange?.((what) => {
      if (what === 'surfaceActions' || what === 'rollback') {
        if (!$('study-section-overview')?.classList.contains('hidden')) mastery();
      }
    });

    return { render };
  });
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { name: 'notebookOverview', factory, radarItems, masteryByCourse, journalLine, goalOf, streakMilestone, timelineGroups, ago };
  }
})(typeof window !== 'undefined' ? window : globalThis);

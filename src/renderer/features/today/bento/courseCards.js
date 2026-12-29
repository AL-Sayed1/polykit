// Today's course cards (deadlines, updates, announcements) follow the course addons: they join a page nobody has arranged
// and leave it again, and a page the person arranged is asked in one quiet line. What the person placed never moves.
(function attachPolyKitBentoCourseCards(global) {
  'use strict';

  const GONE_AFTER_MS = 3000; // an addon may be a moment late at a start, or on its way back from an update
  const KNOWN_KEY = 'polykit_today_courses'; // '1' once these courses have had their cards, or their answer

  /** `layout()` and `save(next)` are the page's; `refresh()` draws its cards again; `reveal(widget)` scrolls to a card. */
  function create({ host, grid, hasCourses, layout, save, refresh, reveal, later = global.setTimeout?.bind(global) }) {
    let line = null;
    let waiting = false;

    function known() {
      try {
        return global.localStorage?.getItem(KNOWN_KEY) === '1';
      } catch {
        return true; // storage off: a question that cannot be answered for good is not asked
      }
    }
    function know(yes) {
      try {
        if (yes) global.localStorage?.setItem(KNOWN_KEY, '1');
        else global.localStorage?.removeItem(KNOWN_KEY);
      } catch {
        // asked again at the next start at worst
      }
    }

    function stopAsking() {
      line?.remove();
      line = null;
    }

    function add(page) {
      stopAsking();
      know(true);
      save(grid.addCourseCards(page));
    }

    function ask() {
      if (line || !host) return;
      line = host.ownerDocument.createElement('div');
      line.className = 'pk-bento-ask';
      line.setAttribute('role', 'status');
      line.innerHTML = '<span>Your courses have cards for deadlines, news and announcements.</span><button type="button" class="pk-quiet-link" data-ask="add">Add them below</button><button type="button" class="pk-quiet-link" data-ask="no">No, thanks</button>';
      line.addEventListener('click', (e) => {
        const answer = e.target.closest('[data-ask]')?.dataset.ask;
        if (answer === 'add') {
          add(grid.takeOver(layout()));
          reveal(grid.COURSE_WIDGETS[0]);
        } else if (answer === 'no') {
          know(true);
          stopAsking();
        }
      });
      host.before(line);
    }

    function gone() {
      waiting = false;
      if (hasCourses()) return;
      know(false);
      const page = layout();
      const next = page.base ? grid.dropCourseCards(page) : page;
      if (JSON.stringify(next) !== JSON.stringify(page)) save(next);
      else refresh(); // the cards left on the page say what they wait for
    }

    /** Runs when the page was read and whenever an addon brings courses or takes them away. */
    function follow() {
      const page = layout();
      if (!hasCourses()) {
        stopAsking();
        if (!waiting) later?.(gone, GONE_AFTER_MS);
        waiting = true;
      } else if (!grid.lacksCourseCards(page)) {
        know(true);
        stopAsking();
      } else if (page.base) add(page);
      else if (!known()) ask();
    }

    return { follow, know };
  }

  const api = { create };
  global.PolyKitBentoCourseCards = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

// PolyKit renderer feature: Settings page layout. Each `.pk-set-section` in index.html gets its heading from
// data-title and a button in the jump bar; rows that only mean something on macOS are hidden elsewhere. The search
// box in that bar narrows the page to the rows and cards that match.
(function attachPolyKitFeatureSettingsLayout(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../core/features.js');
  // What a search matches: the words on screen plus placeholders, tooltips and `data-keywords` synonyms.
  const HINTS = ['placeholder', 'title', 'aria-label', 'data-tip', 'data-keywords'];
  // The single settings inside a card, marked so the match is easy to spot.
  const FIELDS = '.notif-cat-tile, .pk-summary-row, div:has(> .field-label), label, button';

  function haystack(el) {
    const words = [el.textContent || ''];
    for (const node of [el, ...el.querySelectorAll(HINTS.map((a) => `[${a}]`).join(','))]) {
      for (const attr of HINTS) words.push(node.getAttribute(attr) || '');
    }
    return words.join(' ').toLowerCase();
  }

  /** Shows what matches every word of `query` and returns how many rows and cards that is (null: not searching). */
  function filterSettings(view, query) {
    const words = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
    const matches = (text) => words.every((word) => text.includes(word));
    for (const el of view.querySelectorAll('.pk-set-miss')) el.classList.remove('pk-set-miss');
    for (const el of view.querySelectorAll('.pk-set-hit')) el.classList.remove('pk-set-hit');
    if (!words.length) return null;
    let count = 0;
    for (const section of view.querySelectorAll('.pk-set-section')) {
      const whole = matches(String(section.dataset.title || '').toLowerCase());
      let shown = 0;
      // Rows and cards, but not those nested in another one (a card is kept or hidden as a unit).
      const units = [...section.querySelectorAll('.settings-row, .card')].filter((el) => !el.parentElement.closest('.settings-row, .card'));
      for (const unit of units) {
        if (unit.classList.contains('hidden')) continue;
        if (!whole && !matches(`${String(section.dataset.title || '').toLowerCase()} ${haystack(unit)}`)) {
          unit.classList.add('pk-set-miss');
          continue;
        }
        shown += 1;
        if (!whole && unit.classList.contains('card')) {
          for (const field of unit.querySelectorAll(FIELDS)) if (matches(haystack(field))) field.classList.add('pk-set-hit');
        }
      }
      for (const group of section.querySelectorAll('.settings-group, .settings-grid')) {
        if (!units.some((u) => group.contains(u) && !u.classList.contains('pk-set-miss'))) group.classList.add('pk-set-miss');
      }
      if (!shown) section.classList.add('pk-set-miss');
      count += shown;
    }
    return count;
  }

  const factory = pkRegistry.define('settingsLayout', function createSettingsLayout(appCtx) {
    const { polykit, $ } = appCtx;
    const view = $('view-settings');
    if (!view) return {};

    // createTopbarManager does nothing outside macOS, so the setting must not be offered there.
    $('settings-topbar-row')?.classList.toggle('hidden', polykit?.platform !== 'darwin');

    const doc = view.ownerDocument;
    const nav = doc.createElement('nav');
    nav.className = 'pk-set-jump';
    nav.setAttribute('aria-label', 'Settings sections');
    const search = doc.createElement('input');
    search.type = 'search';
    search.id = 'settings-search-input';
    search.className = 'input pk-set-search';
    search.placeholder = 'Search settings';
    search.setAttribute('aria-label', 'Search settings');
    search.autocomplete = 'off';
    search.spellcheck = false;
    const empty = doc.createElement('p');
    empty.className = 'pk-set-empty hidden';
    empty.setAttribute('role', 'status');
    nav.appendChild(search);
    const runSearch = () => {
      const count = filterSettings(view, search.value);
      nav.classList?.toggle('is-searching', count !== null);
      empty.classList?.toggle('hidden', count !== 0);
      empty.textContent = count === 0 ? `No settings match “${search.value.trim()}”.` : '';
      const top = $('workspace-scroll');
      if (count !== null && top) top.scrollTop = 0;
    };
    search.addEventListener('input', runSearch);
    search.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !search.value) return;
      e.preventDefault();
      e.stopPropagation();
      search.value = '';
      runSearch();
    });
    const sections = [...view.querySelectorAll('.pk-set-section')];
    const shortcutsCard = doc.getElementById?.('settings-shortcuts-card');
    const jumpEntries = [];
    let lockedEntry = null;

    const setActive = (activeEntry) => {
      for (const entry of jumpEntries) entry.button.classList?.toggle('is-active', entry === activeEntry);
    };

    const addJumpEntry = (target, label, block = 'start') => {
      const jump = doc.createElement('button');
      jump.type = 'button';
      jump.className = 'btn btn-ghost btn-xs';
      jump.textContent = label;
      const entry = { target, button: jump };
      jump.addEventListener('click', () => {
        lockedEntry = entry;
        setActive(entry);
        target.scrollIntoView({ behavior: 'smooth', block });
      });
      nav.appendChild(jump);
      jumpEntries.push(entry);
      return entry;
    };

    let shortcutsAdded = false;
    for (const section of sections) {
      const heading = doc.createElement('h2');
      heading.className = 'pk-set-heading';
      heading.textContent = section.dataset.title;
      section.prepend(heading);

      addJumpEntry(section, section.dataset.title, 'start');
      if (shortcutsCard && !shortcutsAdded && section.contains?.(shortcutsCard)) {
        addJumpEntry(shortcutsCard, 'Shortcuts', 'center');
        shortcutsAdded = true;
      }
    }

    if (shortcutsCard) {
      if (!shortcutsAdded) addJumpEntry(shortcutsCard, 'Shortcuts', 'center');

      if (!doc.getElementById('settings-quick-launch-row') && shortcutsCard.parentElement) {
        const row = doc.createElement('div');
        row.className = 'settings-row';
        row.id = 'settings-quick-launch-row';
        row.innerHTML = `
          <div>
            <div class="ix-85">Desktop Kip &amp; Pomodoro</div>
            <div class="ix-4">Pop Kip out onto your desktop or open Pomodoro focus controls directly from Settings.</div>
          </div>
          <div class="wrap-flex">
            <button type="button" class="btn btn-sm" id="btn-set-toggle-kip">Pop Out / Dock Kip</button>
            <button type="button" class="btn btn-sm" id="btn-set-open-pomo">Pomodoro Timer</button>
          </div>`;
        shortcutsCard.before(row);
        row.querySelector('#btn-set-toggle-kip')?.addEventListener('click', () => polykit?.kipPet?.toggle?.());
        row.querySelector('#btn-set-open-pomo')?.addEventListener('click', () => appCtx.api?.openPomodoroSheet?.());
      }
    }

    const scroller = $('workspace-scroll');
    if (jumpEntries.length && scroller?.addEventListener) {
      setActive(jumpEntries[0]);
      const unlock = () => { lockedEntry = null; };
      scroller.addEventListener('wheel', unlock, { passive: true });
      scroller.addEventListener('pointerdown', unlock, { passive: true });
      scroller.addEventListener('touchstart', unlock, { passive: true });
      doc.addEventListener?.('keydown', (e) => {
        if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(e.key)) unlock();
      });

      let ticking = false;
      const syncScrollHighlight = () => {
        ticking = false;
        if (lockedEntry || view.classList?.contains('hidden')) return;
        const atBottom = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 6;
        if (atBottom) {
          setActive(jumpEntries[jumpEntries.length - 1]);
          return;
        }
        const anchorY = scroller.getBoundingClientRect().top + 88;
        let active = jumpEntries[0];
        for (const entry of jumpEntries) {
          const rect = entry.target?.getBoundingClientRect?.();
          if (rect && rect.top <= anchorY) active = entry;
        }
        setActive(active);
      };
      scroller.addEventListener(
        'scroll',
        () => {
          if (lockedEntry || ticking || view.classList?.contains('hidden')) return;
          ticking = true;
          (pkRoot.requestAnimationFrame || ((fn) => setTimeout(fn, 16)))(syncScrollHighlight);
        },
        { passive: true },
      );
    }

    view.prepend(nav);
    nav.after?.(empty);
    return {};
  });
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { name: 'settingsLayout', factory, filterSettings };
  }
})(typeof window !== 'undefined' ? window : globalThis);

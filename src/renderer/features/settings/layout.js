// PolyKit renderer feature: Settings page layout. One `.pk-set-section` of index.html shows at a time, picked from a
// side list (a dropdown when the page is narrow); each gets its heading from data-title. The search box above the
// list narrows every section to the rows and cards that match. An addon can bring a section
// of its own (`addPage`): those stand together under PolyKit's, sorted by name. Rows that only mean something on macOS are hidden elsewhere.
(function attachPolyKitFeatureSettingsLayout(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../core/features.js');
  // What a search matches: the words on screen plus placeholders, tooltips and `data-keywords` synonyms.
  const HINTS = ['placeholder', 'title', 'aria-label', 'data-tip', 'data-keywords'];
  // The single settings inside a card, marked so the match is easy to spot.
  const FIELDS = '.notif-cat-tile, .pk-summary-row, div:has(> .field-label), label, button';

  const ADDON_PAGES = 'From your addons';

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
    for (const more of view.querySelectorAll('details.pk-set-more')) {
      const found = words.length > 0 && matches(haystack(more));
      if (found && !more.open) {
        more.open = true;
        more.dataset.pkOpened = '1';
      } else if (!found && more.dataset.pkOpened) {
        more.open = false;
        delete more.dataset.pkOpened;
      }
    }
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
      for (const group of section.querySelectorAll('.settings-group, .settings-grid, .pk-set-more')) {
        const inside = units.filter((u) => group.contains(u));
        if (inside.length && inside.every((u) => u.classList.contains('pk-set-miss'))) group.classList.add('pk-set-miss');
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
    const make = (tag, className) => {
      const el = doc.createElement(tag);
      if (className) el.className = className;
      return el;
    };
    const search = make('input', 'pk-set-search');
    search.type = 'search';
    search.id = 'settings-search-input';
    search.placeholder = 'Search settings';
    search.setAttribute('aria-label', 'Search settings');
    search.autocomplete = 'off';
    search.spellcheck = false;
    const clear = make('button', 'pk-set-clear hidden');
    clear.type = 'button';
    clear.textContent = '×';
    clear.setAttribute('aria-label', 'Clear search');
    const searchBox = make('div', 'pk-set-searchbox');
    // The same magnifier as the Help search.
    searchBox.innerHTML = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L20 20"/></svg>';
    searchBox.appendChild(search);
    searchBox.appendChild(clear);

    const picker = make('select', 'select pk-set-picker');
    picker.id = 'settings-section-picker';
    picker.setAttribute('aria-label', 'Settings section');
    const nav = make('nav', 'pk-set-nav');
    nav.setAttribute('aria-label', 'Settings sections');
    const side = make('div', 'pk-set-side');
    side.appendChild(searchBox);
    side.appendChild(picker);
    side.appendChild(nav);

    const empty = make('p', 'pk-set-empty hidden');
    empty.setAttribute('role', 'status');
    const content = make('div', 'pk-set-content');
    content.appendChild(empty);

    const entries = []; // { section, button, option }, in the order of the list
    const entryOf = (section) => entries.find((e) => e.section === section);
    let current = null;
    let wanted = ''; // the section to come back to after the page loaded again, while its addon has not added it yet

    const paint = () => {
      const searching = Boolean(search.value.trim());
      for (const { section, button } of entries) {
        section.classList.toggle('is-current', section === current);
        const active = !searching && section === current;
        button.classList.toggle('is-active', active);
        button.setAttribute('aria-current', active ? 'page' : 'false');
      }
      picker.value = current?.id || '';
    };

    const look = () => {
      const count = filterSettings(view, search.value);
      view.classList?.toggle('is-searching', count !== null);
      clear.classList.toggle('hidden', !search.value);
      empty.classList.toggle('hidden', count !== 0);
      empty.textContent = count === 0 ? `No settings match “${search.value.trim()}”.` : '';
      paint();
    };
    const runSearch = () => {
      look();
      const top = $('workspace-scroll');
      if (search.value.trim() && top) top.scrollTop = 0;
    };

    /** Shows one section, leaving any search. A field still being typed in is left first, which saves it. */
    const show = (section) => {
      if (!section) return;
      wanted = '';
      const active = doc.activeElement;
      if (active && active !== search && active !== picker && view.contains?.(active)) active.blur?.();
      current = section;
      if (search.value) {
        search.value = '';
        runSearch();
      } else paint();
      entryOf(section).button.scrollIntoView?.({ block: 'nearest' });
      const top = $('workspace-scroll');
      if (top) top.scrollTop = 0;
    };

    /** Brings a control on this page into view: its section, any collapsed block around it, then the scroll. */
    const reveal = (target) => {
      const el = typeof target === 'string' ? $(target) : target;
      if (!el) return;
      show(entries.find((e) => e.section.contains?.(el))?.section);
      for (let more = el.closest?.('details'); more; more = more.parentElement?.closest('details')) more.open = true;
      if (!entryOf(el)) el.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' }); // a whole section is already at the top
    };

    search.addEventListener('input', runSearch);
    const clearSearch = () => {
      search.value = '';
      runSearch();
    };
    search.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !search.value) return;
      e.preventDefault();
      e.stopPropagation();
      clearSearch();
    });
    clear.addEventListener('click', () => {
      clearSearch();
      search.focus?.();
    });
    picker.addEventListener('change', () => show(entries.find((e) => e.section.id === picker.value)?.section));

    // The pages of addons: a group of their own at the end of the list, there while an addon has one.
    const group = make('div', 'pk-set-group');
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', ADDON_PAGES);
    const groupName = make('div', 'pk-set-group-name');
    groupName.textContent = ADDON_PAGES;
    group.appendChild(groupName);
    const options = make('optgroup');
    options.label = ADDON_PAGES;
    const watches = new Map(); // page -> its MutationObserver

    /** Puts a section on the page and in the list, before the entry `next` or at the end. */
    function add(section, next = null, list = nav, choices = picker) {
      const heading = make('h2', 'pk-set-heading');
      heading.textContent = section.dataset.title;
      section.prepend(heading);

      const button = make('button', 'pk-set-tab');
      button.type = 'button';
      button.textContent = section.dataset.title;
      button.addEventListener('click', () => show(section));
      const option = make('option');
      option.value = section.id;
      option.textContent = section.dataset.title;
      if (next) {
        next.button.before(button);
        next.option.before(option);
        next.section.before(section);
      } else {
        list.appendChild(button);
        choices.appendChild(option);
        content.appendChild(section);
      }
      entries.splice(next ? entries.indexOf(next) : entries.length, 0, { section, button, option });
      if (wanted === section.id) show(section);
      else if (search.value) runSearch();
      else paint();
    }
    /** Adds the page of an addon, in its place by name. */
    function addPage(section) {
      const name = section.dataset.title;
      const order = (other) => other.localeCompare(name, undefined, { sensitivity: 'base', numeric: true });
      if (!group.isConnected) {
        nav.appendChild(group);
        picker.appendChild(options);
      }
      add(section, entries.find(({ section: s }) => s.dataset.addon && (order(s.dataset.title) || (s.dataset.addon > section.dataset.addon ? 1 : -1)) > 0), group, options);
      // What an addon draws on its page while somebody searches is looked through too.
      const watch = new doc.defaultView.MutationObserver(() => { if (search.value) look(); });
      watch.observe(section, { childList: true, subtree: true });
      watches.set(section, watch);
    }
    /** Takes an addon's page out again. Whoever was looking at it is back at the first section. */
    function removePage(section) {
      const entry = entryOf(section);
      if (!entry) return;
      watches.get(section)?.disconnect();
      watches.delete(section);
      entries.splice(entries.indexOf(entry), 1);
      for (const el of Object.values(entry)) el.remove();
      if (!entries.some((e) => e.section.dataset.addon)) {
        group.remove();
        options.remove();
      }
      if (current === section) show(first);
      else if (search.value) runSearch();
    }
    for (const section of view.querySelectorAll('.pk-set-section')) add(section);
    const first = entries[0]?.section || null;
    current = first;

    const shell = make('div', 'pk-set-shell');
    shell.appendChild(side);
    shell.appendChild(content);
    view.appendChild(shell);
    paint();
    pkRoot.PolyKitSettingsLayout = { reveal, addPage, removePage };
    // The page loads again after some addon changes: Settings opens where it was.
    pkRoot.PolyKitAddonChanges?.keepPlace('settings', {
      save: () => current?.id,
      restore: (id) => {
        const entry = entries.find((e) => e.section.id === id);
        if (entry) show(entry.section);
        else wanted = String(id || '');
      },
    });
    return {};
  });
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { name: 'settingsLayout', factory, filterSettings };
  }
})(typeof window !== 'undefined' ? window : globalThis);

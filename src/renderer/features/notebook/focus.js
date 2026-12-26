// PolyKit renderer feature: Focus Mode. The note sidebar, the app sidebar and the extra chrome step aside, for reading
// as much as for writing. It lasts until it is turned off: reaching for a sidebar only brings it back for a moment, and
// the next click on the page (or key typed) sends it away again. No sidebar preference is changed.
(function attachPolyKitFeatureNotebookFocus(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../core/features.js');

  const factory = pkRegistry.define('notebookFocus', function createNotebookFocusFeature(appCtx) {
    const { $, prefs } = appCtx;
    const EDGE_PX = 12;
    const TYPING_PREF = 'polykit_notes_focus_typing';

    let held = false; // the mode itself
    let away = false; // whether the sidebars are out of sight at this moment
    let changed = null;

    const whenTyping = () => prefs?.get(TYPING_PREF) === '1';

    /** The ribbon button and the choice under its arrow. */
    function sync() {
      const btn = $('nb-focus');
      if (btn) {
        btn.setAttribute('aria-pressed', String(held));
        btn.title = held ? 'Leave Focus Mode (Esc)' : 'Focus Mode: hide both sidebars to read or write';
        btn.setAttribute('data-tip-title', held ? 'Focus Mode (On)' : 'Focus Mode');
        btn.setAttribute('data-tip-desc', held
          ? 'Move the pointer to the left edge when you need a sidebar. Click the page and it slides away again.'
          : 'Hides both sidebars and the page header, for reading or writing without distractions.');
        btn.setAttribute('data-tip-meta', held ? 'Click again or press Esc to leave' : 'Leave with Esc or this button');
      }
      const option = $('nb-focus-typing');
      if (option) {
        option.setAttribute('aria-checked', String(whenTyping()));
        option.textContent = `${whenTyping() ? '✓ ' : ''}Start when I type`;
      }
    }

    function hide(next) {
      if (away === next) return;
      away = next;
      $('study-section-notes')?.classList.toggle('is-focus', away);
      document.body.classList.toggle('pk-writing-focus', away);
      changed?.();
    }

    function set(next) {
      held = next;
      hide(next);
      sync();
    }

    /** Call on every edit made by typing. */
    function typed() {
      if (held) hide(true);
      else if (whenTyping()) set(true);
    }

    function toggleTyping() {
      prefs?.set(TYPING_PREF, whenTyping() ? '0' : '1');
      sync();
    }

    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !away || e.defaultPrevented || appCtx.features.notebookSuggest?.isOpen()) return;
      set(false);
    });
    document.addEventListener('mousemove', (e) => {
      if (away && e.clientX <= EDGE_PX) hide(false);
    });
    // On the click, not the press: the page widens, and must not move under a pointer that is still down.
    document.addEventListener('click', (e) => {
      if (!held || away) return;
      if (['nb-main', 'nb-doc'].includes(e.target.id) || e.target.closest?.('#nb-editor, #nb-title')) hide(true);
    }, true);

    return {
      typed,
      sync,
      toggleTyping,
      toggle: () => set(!held),
      /** Shows the sidebars without ending the mode. */
      peek: () => hide(false),
      away: () => away,
      on: () => held,
      onChange: (fn) => { changed = fn; },
    };
  });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { name: 'notebookFocus', factory };
  }
})(typeof window !== 'undefined' ? window : globalThis);

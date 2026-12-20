// PolyKit renderer feature: Focus Mode. Toggling Focus ON arms auto-focus so the note sidebar,
// the app sidebar and the extra chrome step aside as soon as you start typing (no autosave wait).
// Temporary: no sidebar preference is changed.
(function attachPolyKitFeatureNotebookFocus(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../core/features.js');

  const factory = pkRegistry.define('notebookFocus', function createNotebookFocusFeature(appCtx) {
    const { $ } = appCtx;
    const EDGE_PX = 12;

    let armed = false;
    let on = false;

    function syncButton() {
      const btn = $('nb-focus');
      if (!btn) return;
      btn.setAttribute?.('aria-pressed', String(armed));
      btn.setAttribute?.('data-tip-title', armed ? 'Auto-Focus Mode (On)' : 'Auto-Focus Mode (Off)');
      btn.setAttribute?.('data-tip-desc', armed
        ? 'Sidebars slide away automatically as soon as you type and page headers fade out. Your saved sidebar widths are never changed.'
        : 'Click to arm Auto-Focus. As soon as you start typing, both the app sidebar and notebooks sidebar slide away and page headers fade out for distraction-free writing.');
      btn.setAttribute?.('data-tip-meta', armed
        ? 'Click to turn off · Press Esc or touch the left edge to bring sidebars back'
        : 'Exit anytime: press Esc or move your mouse to the left edge');
      btn.setAttribute?.('data-tip-delay', '120');
      btn.title = armed
        ? 'Auto-Focus is ON — sidebars slide away as soon as you type (click to turn off)'
        : 'Auto-Focus Mode — turn on to slide sidebars away as soon as you type';
    }

    function set(next) {
      if (on === next) {
        syncButton();
        return;
      }
      on = next;
      $('study-section-notes')?.classList.toggle('is-focus', on);
      document.body.classList.toggle('pk-writing-focus', on);
      syncButton();
    }

    const exit = () => set(false);

    function toggle() {
      armed = !armed;
      if (!armed) set(false);
      else syncButton();
    }

    /** Call on every edit made by typing — enters immediately when auto-focus is armed. */
    function typed() {
      if (armed && !on) set(true);
    }

    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !on || appCtx.features.notebookSuggest?.isOpen()) return;
      exit();
    });
    document.addEventListener('mousemove', (e) => {
      if (on && e.clientX <= EDGE_PX) exit();
    });

    return {
      typed,
      exit,
      toggle,
      active: () => on,
      armed: () => armed,
    };
  });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { name: 'notebookFocus', factory };
  }
})(typeof window !== 'undefined' ? window : globalThis);

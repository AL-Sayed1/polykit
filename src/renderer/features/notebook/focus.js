// PolyKit renderer feature: Focus Mode. After a moment of uninterrupted typing the note sidebar,
// the app sidebar and the extra chrome step aside. Temporary: no sidebar preference is changed.
(function attachPolyKitFeatureNotebookFocus(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../core/features.js');

  const factory = pkRegistry.define('notebookFocus', function createNotebookFocusFeature(appCtx) {
    const { $ } = appCtx;
    const ENTER_AFTER = 1200;
    // A longer pause than this starts the count again.
    const PAUSE = 1500;
    const EDGE_PX = 12;

    let since = 0;
    let last = 0;
    let on = false;

    function set(next) {
      since = 0;
      if (on === next) return;
      on = next;
      $('study-section-notes')?.classList.toggle('is-focus', on);
      document.body.classList.toggle('pk-writing-focus', on);
      $('nb-focus')?.setAttribute('aria-pressed', String(on));
    }

    const exit = () => set(false);

    /** Call on every edit made by typing. */
    function typed() {
      if (on) return;
      const now = Date.now();
      if (!since || now - last > PAUSE) since = now;
      last = now;
      if (now - since >= ENTER_AFTER) set(true);
    }

    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !on || appCtx.features.notebookSuggest?.isOpen()) return;
      exit();
    });
    document.addEventListener('mousemove', (e) => {
      if (!on) since = 0;
      else if (e.clientX <= EDGE_PX) exit();
    });

    return { typed, exit, toggle: () => set(!on), active: () => on };
  });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { name: 'notebookFocus', factory };
  }
})(typeof window !== 'undefined' ? window : globalThis);

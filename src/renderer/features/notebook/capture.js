// PolyKit renderer feature: quick capture — a note into today's journal from anywhere, no folder to pick.
(function attachPolyKitFeatureNotebookCapture(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../core/features.js');
  const factory = pkRegistry.define('notebookCapture', function createNotebookCaptureFeature(appCtx) {
    const { polykit, $, toast } = appCtx;
    let openNow = false;
    let draft = '';

    const label = () => pkRoot.PolyKitShortcutState.label('notebook.quickCapture');

    /** True when the text was added. `quiet` leaves the confirmation to the caller (Desktop Kip). */
    async function capture(text, { quiet = false } = {}) {
      const note = String(text || '').trim();
      if (!note) return false;
      const res = await polykit?.notebook?.capture({ text: note }).catch((err) => ({ success: false, message: err.message }));
      if (!res?.success) {
        toast(res?.message || 'That note could not be saved');
        return false;
      }
      if (!quiet) toast("Added to today's journal");
      return true;
    }

    /** `prefill` (from Spotlight) is added after any text still waiting from last time. */
    async function open(prefill) {
      if (openNow) return;
      openNow = true;
      const input = document.createElement('textarea');
      input.className = 'input pk-capture-input';
      input.rows = 4;
      input.maxLength = 20000;
      input.dir = 'auto';
      input.placeholder = 'Jot it down. Enter saves, Shift+Enter adds a line.';
      input.setAttribute('aria-label', 'Quick note');
      input.value = [draft, typeof prefill === 'string' ? prefill : ''].filter(Boolean).join('\n');
      const done = pkRoot.PolyKitSheet.open({
        title: 'Quick note',
        text: "Goes into today's journal.",
        body: input,
        buttons: [
          { label: 'Cancel', value: null },
          // A failed save keeps the sheet open, so nothing typed is lost.
          { label: 'Save note', primary: true, value: async () => ((await capture(input.value)) ? true : undefined) },
        ],
      });
      input.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
        e.preventDefault();
        input.closest('.pk-sheet')?.querySelector('.btn-primary')?.click();
      });
      // Escape or a click outside keeps the text for next time.
      draft = (await done) ? '' : input.value;
      openNow = false;
    }

    const showKeys = () => {
      const kbd = $('ov-capture-kbd');
      if (kbd) kbd.textContent = label();
    };
    showKeys();
    pkRoot.PolyKitShortcutState.onChange(showKeys);

    return { capture, open, shortcut: label };
  });
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { name: 'notebookCapture', factory };
  }
})(typeof window !== 'undefined' ? window : globalThis);

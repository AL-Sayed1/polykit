// PolyKit renderer feature: the headings of the open note, as quiet ticks at the page's edge that open into a list.
// Resting on them or tabbing to them shows the list; a click goes to that heading.
(function attachPolyKitFeatureNotebookOutline(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../core/features.js');
  const MIN_HEADINGS = 2;
  const REDRAW_MS = 200;
  const TOP_PX = 90;

  /** Headings with words in them, indented from the highest level used: [{ pos, level, text, depth }]. */
  function outline(sections, textAt) {
    const list = sections.map(({ pos, level }) => ({ pos, level, text: textAt(pos).trim() })).filter((h) => h.text);
    const top = Math.min(...list.map((h) => h.level));
    return list.map((h) => ({ ...h, depth: Math.min(3, h.level - top) }));
  }

  const factory = pkRegistry.define('notebookOutline', function createNotebookOutlineFeature(appCtx) {
    const { $, esc } = appCtx;
    const fold = () => appCtx.features.notebookFold;
    let editor = null;
    let headings = [];
    let drawn = '';
    let timer = null;
    let frame = 0;

    const host = () => $('nb-outline');

    function render() {
      const el = host();
      if (!el || !editor) return;
      const { doc } = editor.state;
      const shown = appCtx.features.notebookPage.current();
      headings = shown ? outline(fold().sections(doc), (pos) => doc.nodeAt(pos).textContent) : [];
      if (headings.length < MIN_HEADINGS) headings = [];
      el.classList.toggle('hidden', !headings.length);
      const next = JSON.stringify(headings.map((h) => [h.depth, h.text]));
      if (next !== drawn) {
        drawn = next;
        el.innerHTML = `<div class="pk-nb-outline-list">${headings.map((h, i) => `<button type="button" data-heading="${i}" data-depth="${h.depth}"><span dir="auto">${esc(h.text)}</span></button>`).join('')}</div>`;
      }
      follow();
    }

    /** Marks the heading the reader is under. */
    function follow() {
      if (!headings.length) return;
      const top = $('nb-main').getBoundingClientRect().top + TOP_PX;
      let current = 0;
      headings.forEach((h, i) => {
        const box = editor.view.nodeDOM(h.pos)?.getBoundingClientRect?.();
        if (box?.height && box.top <= top) current = i;
      });
      host().querySelectorAll('[data-heading]').forEach((el, i) => {
        if (i === current) el.setAttribute('aria-current', 'true');
        else el.removeAttribute('aria-current');
      });
    }

    function bind(next) {
      editor = next;
      editor.on('transaction', ({ transaction }) => {
        if (!transaction.docChanged) return;
        clearTimeout(timer);
        timer = setTimeout(render, REDRAW_MS);
      });
    }

    host()?.addEventListener('click', (e) => {
      const heading = headings[e.target.closest('[data-heading]')?.dataset.heading];
      if (!heading) return;
      fold().reveal(heading.pos);
      const calm = pkRoot.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      editor.view.nodeDOM(heading.pos)?.scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' });
    });
    $('nb-main')?.addEventListener('scroll', () => {
      pkRoot.cancelAnimationFrame(frame);
      frame = pkRoot.requestAnimationFrame(follow);
    }, { passive: true });

    return { bind, render };
  });
  if (typeof module !== 'undefined' && module.exports) module.exports = { name: 'notebookOutline', factory, outline };
})(typeof window !== 'undefined' ? window : globalThis);

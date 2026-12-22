// PolyKit renderer feature: resting on a [[page link]] or a document citation shows what it leads to, without
// leaving the note.
(function attachPolyKitFeatureNotebookHover(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../../core/features.js');
  const DELAY_MS = 450;
  const EDGE = 10;
  const GAP = 8;
  const MAX_LINES = 40;
  const TARGETS = '.pk-wiki-link, a[href^="polykit://open/source/"]';

  /** The start of a note, never cut inside a code block. */
  function opening(markdown) {
    const lines = String(markdown || '').split('\n');
    const head = lines.slice(0, MAX_LINES);
    if (head.filter((line) => /^\s*```/.test(line)).length % 2) head.push('```');
    return head.join('\n');
  }

  const factory = pkRegistry.define('notebookHover', function createNotebookHoverFeature(appCtx) {
    const { polykit } = appCtx;
    const Docs = pkRoot.PolyKitSourceDocs;
    const Refs = pkRoot.PolyKitNoteRefs;
    let card = null; // { el, view }
    let over = null;
    let timer = null;

    function hide() {
      clearTimeout(timer);
      over = null;
      card?.view?.destroy();
      card?.el.remove();
      card = null;
    }

    const add = (parent, tag, className, text) => {
      const el = document.createElement(tag);
      el.className = className;
      el.dir = 'auto';
      if (text) el.textContent = text;
      parent.append(el);
      return el;
    };

    async function pageCard(el, title) {
      const page = appCtx.features.notebookTree.pages().find((p) => Refs.fold(p.title) === Refs.fold(title));
      if (!page) {
        add(el, 'strong', 'pk-hover-title', title);
        add(el, 'p', 'pk-hover-text', 'No page with this name yet. Click to create it.');
        return null;
      }
      const res = await polykit.notebook.readPage({ id: page.id });
      if (!res.success) return null;
      add(el, 'strong', 'pk-hover-title', res.page.title);
      if (!res.page.markdown.trim()) {
        add(el, 'p', 'pk-hover-text', 'This page is empty.');
        return null;
      }
      return appCtx.features.notebookPreview.mount(add(el, 'div', 'pk-nb-editor pk-hover-body'), opening(res.page.markdown), { label: `Preview of ${res.page.title}` });
    }

    async function citationCard(el, href) {
      const { sourceId, highlightId, page } = Docs.parseLink(href) || {};
      const res = await polykit.reader.source({ sourceId }).catch(() => null);
      if (!res?.success) {
        add(el, 'p', 'pk-hover-text', 'This document is not on this computer. Open it once from its course or note.');
        return null;
      }
      const highlight = res.source.highlights.find((h) => h.id === highlightId);
      const n = highlight ? Docs.pageOf(highlight) : page;
      add(el, 'strong', 'pk-hover-title', res.source.name);
      if (n) add(el, 'span', 'pk-hover-meta', `Page ${n}`);
      if (highlightId && !highlight) add(el, 'p', 'pk-hover-text', 'This highlight was deleted. The link still opens the document.');
      else if (highlight?.text) add(el, 'p', 'pk-hover-text', highlight.text);
      if (highlight?.note) add(el, 'p', 'pk-hover-note', highlight.note);
      return null;
    }

    function position(el, target) {
      const box = target.getClientRects()[0] || target.getBoundingClientRect();
      const { offsetWidth: w, offsetHeight: h } = el;
      const below = box.bottom + GAP;
      el.style.left = `${Math.max(EDGE, Math.min(box.left, pkRoot.innerWidth - w - EDGE))}px`;
      el.style.top = `${below + h > pkRoot.innerHeight - EDGE ? Math.max(EDGE, box.top - h - GAP) : below}px`;
    }

    async function show(target) {
      const el = document.createElement('div');
      el.className = 'pk-notebook pk-hover-card';
      el.setAttribute('role', 'tooltip');
      const view = await (target.dataset.wikiLink ? pageCard(el, target.dataset.wikiLink) : citationCard(el, target.getAttribute('href'))).catch(() => null);
      if (el.childElementCount) add(el, 'span', 'pk-hover-foot', `Click to open · ${pkRoot.PolyKitPlatform.isMac() ? 'Option' : 'Alt'}+click to edit`);
      if (over !== target || !target.isConnected || !el.childElementCount) {
        view?.destroy();
        return;
      }
      card = { el, view };
      document.body.append(el);
      position(el, target);
    }

    function extension() {
      const Kit = pkRoot.PolyKitEditorKit;
      return Kit.Extension.create({
        name: 'pkHover',
        addProseMirrorPlugins() {
          return [new Kit.Plugin({
            props: {
              handleDOMEvents: {
                mouseover(_view, event) {
                  const target = event.target.closest?.(TARGETS);
                  if (!target || target === over || event.buttons) return false;
                  hide();
                  over = target;
                  timer = setTimeout(() => show(target), DELAY_MS);
                  return false;
                },
                mouseout(_view, event) {
                  if (over && !over.contains(event.relatedTarget)) hide();
                  return false;
                },
                mousedown() {
                  hide();
                  return false;
                },
                keydown() {
                  hide();
                  return false;
                },
              },
            },
            view: () => ({ destroy: hide }),
          })];
        },
      });
    }

    document.addEventListener('scroll', () => { if (over) hide(); }, true);
    pkRoot.addEventListener?.('blur', hide);

    return { extension, hide };
  });
  if (typeof module !== 'undefined' && module.exports) module.exports = { name: 'notebookHover', factory, opening };
})(typeof window !== 'undefined' ? window : globalThis);

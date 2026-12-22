// PolyKit renderer feature: the document reader's side panel: highlights with the notes that cite them, the document's
// own contents, and small pictures of its pages.
(function attachPolyKitFeatureReaderPanel(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../core/features.js');
  const TABS = [['marks', 'Highlights'], ['outline', 'Contents'], ['pages', 'Pages']];
  const THUMB_WIDTH = 132;
  const MAX_OUTLINE = 600;

  const factory = pkRegistry.define('readerPanel', function createReaderPanelFeature(appCtx) {
    const { esc } = appCtx;
    const Docs = pkRoot.PolyKitSourceDocs;
    const icon = (name, size = 15) => pkRoot.PolyKitIcons.svg(name, size);

    /** handlers: goTo(n), goToDest(dest), reveal(highlight), cite(highlight), link(highlight), openNote({ kind, id }), viewer(), pictureUrl(ref). */
    function create(host, handlers) {
      let tab = 'marks';
      let source = null;
      let citations = [];
      let outline = null;
      let watcher = null;
      host.innerHTML = `<div class="pk-rd-tabs" role="tablist" aria-label="Document panel">${TABS.map(([id, label]) => `<button type="button" role="tab" data-tab="${id}">${label}</button>`).join('')}</div><div class="pk-rd-panel-body" role="tabpanel"></div>`;
      const body = host.querySelector('.pk-rd-panel-body');

      function label(h) {
        if (h.type === 'note') return `<span class="pk-rd-item-area">${icon('note')} ${esc(h.note)}</span>`;
        if (h.type !== 'area') return esc(h.text);
        return `<span class="pk-rd-item-area">${icon('area')} Figure</span>${h.image ? `<img class="pk-rd-item-picture" data-ref="${esc(h.image)}" alt="Captured area" />` : ''}`;
      }

      function drawMarks() {
        const list = source?.highlights || [];
        if (!list.length) {
          body.innerHTML = '<p class="pk-rd-empty">Highlight text, write a note on a page, or capture a figure. Everything you mark is listed here.</p>';
          return;
        }
        const citing = new Map();
        for (const c of citations) for (const id of c.highlights) citing.set(id, [...(citing.get(id) || []), c]);
        let page = 0;
        body.innerHTML = list.map((h) => {
          const n = Docs.pageOf(h);
          const head = n === page ? '' : `<h4 class="pk-rd-list-page">Page ${n}</h4>`;
          page = n;
          const notes = (citing.get(h.id) || []).map((c) => `<button type="button" class="pk-rd-cited" data-kind="${esc(c.kind)}" data-note="${esc(c.id)}" title="Open the note that cites this">${icon('page', 12)}<span dir="auto">${esc(c.title)}</span></button>`).join('');
          return `${head}<div class="pk-rd-item" data-id="${esc(h.id)}" data-color="${esc(h.color)}">
              <button type="button" class="pk-rd-item-main" data-act="reveal" dir="auto">${label(h)}</button>
              ${h.note && h.type !== 'note' ? `<p class="pk-rd-item-note" dir="auto">${esc(h.note)}</p>` : ''}
              <div class="pk-rd-item-foot">${notes}<button type="button" class="pk-rd-item-cite" data-act="cite" title="Add it to the open note, with a link to this place">${icon('quote', 13)} Add to note</button><button type="button" class="pk-rd-item-cite" data-act="link" title="Add only a link to this place to the open note" aria-label="Link only">${icon('link', 13)}</button></div>
            </div>`;
        }).join('');
        for (const img of body.querySelectorAll('img[data-ref]')) {
          handlers.pictureUrl(img.dataset.ref).then((url) => { if (url) img.src = url; });
        }
      }

      async function drawOutline() {
        const mine = source;
        outline ||= handlers.viewer().outline();
        const tree = await outline;
        if (mine !== source || tab !== 'outline') return;
        const rows = [];
        const walk = (items, depth) => {
          for (const item of items || []) {
            if (rows.length >= MAX_OUTLINE) return;
            rows.push({ item, depth });
            walk(item.items, depth + 1);
          }
        };
        walk(tree, 0);
        if (!rows.length) {
          body.innerHTML = '<p class="pk-rd-empty">This document has no table of contents. Use Pages or search instead.</p>';
          return;
        }
        body.replaceChildren(...rows.map(({ item, depth }) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'pk-rd-outline';
          b.dir = 'auto';
          b.style.setProperty('--depth', String(Math.min(depth, 5)));
          b.textContent = item.title;
          b.addEventListener('click', () => handlers.goToDest(item.dest));
          return b;
        }));
      }

      function drawPages() {
        const viewer = handlers.viewer();
        const mine = source;
        body.replaceChildren(...Array.from({ length: viewer.pageCount() }, (_, i) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'pk-rd-thumb';
          b.dataset.page = String(i + 1);
          b.setAttribute('aria-label', `Page ${i + 1}`);
          b.append(Object.assign(document.createElement('span'), { className: 'pk-rd-thumb-page' }), Object.assign(document.createElement('span'), { textContent: String(i + 1) }));
          b.addEventListener('click', () => handlers.goTo(i + 1));
          return b;
        }));
        watcher = new pkRoot.IntersectionObserver((entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            watcher?.unobserve(entry.target);
            viewer.thumbnail(Number(entry.target.dataset.page), THUMB_WIDTH)
              .then((canvas) => { if (mine === source) entry.target.firstChild.replaceChildren(canvas); })
              .catch(() => {});
          }
        }, { root: body, rootMargin: '200px' });
        for (const b of body.children) watcher.observe(b);
        setPage(viewer.page(), true);
      }

      function draw() {
        watcher?.disconnect();
        watcher = null;
        for (const b of host.querySelectorAll('[data-tab]')) b.setAttribute('aria-selected', String(b.dataset.tab === tab));
        body.className = `pk-rd-panel-body is-${tab}`;
        body.replaceChildren();
        if (!source || host.classList.contains('hidden')) return;
        if (tab === 'marks') drawMarks();
        else if (tab === 'outline') drawOutline();
        else drawPages();
      }

      function setPage(n, center = false) {
        if (tab !== 'pages') return;
        for (const b of body.querySelectorAll('.is-current')) b.classList.remove('is-current');
        const b = body.children[n - 1];
        b?.classList.add('is-current');
        b?.scrollIntoView({ block: center ? 'center' : 'nearest' });
      }

      host.addEventListener('click', (e) => {
        const next = e.target.closest('[data-tab]');
        if (next) {
          tab = next.dataset.tab;
          draw();
          return;
        }
        const note = e.target.closest('[data-note]');
        if (note) {
          handlers.openNote({ kind: note.dataset.kind, id: note.dataset.note });
          return;
        }
        const act = e.target.closest('[data-act]')?.dataset.act;
        const highlight = source?.highlights.find((h) => h.id === e.target.closest('[data-id]')?.dataset.id);
        if (highlight && act) handlers[act](highlight);
      });

      return {
        draw,
        setPage,
        /** A new document, or the same one with other highlights. */
        update(nextSource, nextCitations = citations) {
          if (nextSource?.id !== source?.id) outline = null;
          const same = nextSource?.id === source?.id && body.childElementCount;
          source = nextSource;
          citations = nextCitations;
          // Contents and pages do not depend on highlights, so they are not drawn again (and keep their scroll).
          if (!same || tab === 'marks') draw();
        },
      };
    }

    return { create };
  });
  if (typeof module !== 'undefined' && module.exports) module.exports = { name: 'readerPanel', factory };
})(typeof window !== 'undefined' ? window : globalThis);

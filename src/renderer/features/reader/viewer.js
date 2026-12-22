// PolyKit renderer feature: the scrolling pages of the document reader. Only pages near the screen are drawn. Every
// place is a page number and shares (0 to 1) of that page, so zoom and window size never matter to a highlight.
(function attachPolyKitFeatureReaderViewer(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../core/features.js');
  const MIN_ZOOM = 0.25;
  const MAX_ZOOM = 5;
  const PAGE_GAP = 14;
  const SIDE_PAD = 16;
  const MAX_CANVAS_PIXELS = 20e6;
  const KEEP_DRAWN = 12;
  const CROP_SCALE = 2.5;
  const MAX_CROP_SIDE = 2400;
  const CSS_UNITS = 96 / 72;
  const MIN_AREA_PX = 8;

  const factory = pkRegistry.define('readerViewer', function createReaderViewerFeature(appCtx) {
    const Geometry = pkRoot.PolyKitReaderGeometry;

    const div = (className, parent) => {
      const el = document.createElement('div');
      el.className = className;
      parent?.append(el);
      return el;
    };
    const place = (el, r) => {
      el.style.left = `${r.x * 100}%`;
      el.style.top = `${r.y * 100}%`;
      el.style.width = `${r.w * 100}%`;
      el.style.height = `${r.h * 100}%`;
      return el;
    };

    /**
     * Mounts a viewer in `host`. Handlers: onPage(n), onZoom(zoom, fit), onSelect(), onHighlight(highlight, rect),
     * onArea({ p, x, y, w, h }), onPlace({ p, x, y }) with the note tool, onNote(highlight, pointerdown event),
     * onEditNote(highlight), onScroll(), onNavigate() before an internal link jumps.
     */
    function create(host, handlers = {}) {
      const scroller = div('pk-rd-scroll', host);
      scroller.tabIndex = 0;
      scroller.setAttribute('role', 'document');
      const column = div('pk-rd-pages', scroller);

      let opened = null; // { pdf, pdfjs, close }
      let pages = [];
      let zoom = 1;
      let fit = 'width';
      let current = 1;
      let highlights = [];
      let flashing = null; // the highlight to blink
      let hits = { list: [], at: -1 };
      let tool = 'select'; // or 'highlight', 'note', 'area'
      let selecting = false;
      let zoomTimer = null;

      /* ---------------------------------------------------------- layout */

      const scale = () => zoom * CSS_UNITS;

      function size(page) {
        page.el.style.width = `${page.w * scale()}px`;
        page.el.style.height = `${page.h * scale()}px`;
        page.el.style.setProperty('--total-scale-factor', String(scale()));
      }

      function fitted() {
        const page = pages[current - 1] || pages[0];
        if (!page) return zoom;
        const width = (scroller.clientWidth - SIDE_PAD * 2) / (page.w * CSS_UNITS);
        if (fit !== 'page') return width;
        return Math.min(width, (scroller.clientHeight - PAGE_GAP * 2) / (page.h * CSS_UNITS));
      }

      /** The page and share of it at the top of the screen, to come back to after a change of size. */
      function anchor() {
        const top = scroller.scrollTop;
        const page = pages.find((p) => p.el.offsetTop + p.el.offsetHeight > top) || pages[0];
        return page && { page, share: (top - page.el.offsetTop) / page.el.offsetHeight };
      }
      function restore(at) {
        if (at) scroller.scrollTop = at.page.el.offsetTop + at.share * at.page.el.offsetHeight;
      }

      function applyZoom(next) {
        const wanted = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, next));
        if (!Number.isFinite(wanted) || Math.abs(wanted - zoom) < 0.0005) return;
        const at = anchor();
        zoom = wanted;
        pages.forEach(size);
        restore(at);
        handlers.onZoom?.(zoom, fit);
        clearTimeout(zoomTimer);
        zoomTimer = setTimeout(drawVisible, 120);
      }

      function setZoom(next) {
        fit = null;
        applyZoom(next);
        handlers.onZoom?.(zoom, fit);
      }
      function setFit(mode) {
        fit = mode;
        applyZoom(fitted());
        handlers.onZoom?.(zoom, fit);
      }

      /* ---------------------------------------------------------- drawing */

      const near = (page, margin) => page.el.offsetTop < scroller.scrollTop + scroller.clientHeight + margin
        && page.el.offsetTop + page.el.offsetHeight > scroller.scrollTop - margin;

      function drawVisible() {
        if (!opened || !scroller.clientHeight) return;
        for (const page of pages) if (near(page, scroller.clientHeight * 0.75)) draw(page);
        const drawn = pages.filter((p) => p.canvas);
        if (drawn.length <= KEEP_DRAWN) return;
        drawn.sort((a, b) => Math.abs(b.n - current) - Math.abs(a.n - current)).slice(0, drawn.length - KEEP_DRAWN)
          .forEach((page) => { if (!near(page, scroller.clientHeight)) release(page); });
      }

      function release(page) {
        // A note being written on it stays until it is finished.
        if (opened && page.el.querySelector('textarea')) return;
        page.task?.cancel();
        page.textLayer?.cancel();
        page.el.replaceChildren();
        // Frees the bitmap now rather than when it is collected.
        if (page.canvas) page.canvas.width = 0;
        Object.assign(page, { canvas: null, task: null, textLayer: null, marks: null, notes: null, drawnAt: 0 });
      }

      async function pdfPage(page) {
        page.pdf ||= await opened.pdf.getPage(page.n);
        return page.pdf;
      }

      async function draw(page) {
        const target = scale();
        if (page.drawnAt === target) return;
        page.drawnAt = target;
        const session = opened;
        try {
          const pdf = await pdfPage(page);
          if (opened !== session || page.drawnAt !== target) return;
          measure(page, pdf);
          const viewport = pdf.getViewport({ scale: target });
          const density = Math.min(pkRoot.devicePixelRatio || 1, Math.sqrt(MAX_CANVAS_PIXELS / (viewport.width * viewport.height)));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.floor(viewport.width * density));
          canvas.height = Math.max(1, Math.floor(viewport.height * density));
          page.task?.cancel();
          page.task = pdf.render({ canvas, viewport: pdf.getViewport({ scale: target * density }) });
          await page.task.promise;
          if (opened !== session || page.drawnAt !== target) return;
          if (page.canvas) {
            // Only the zoom changed: the text over the page follows it on its own.
            page.canvas.replaceWith(canvas);
            page.canvas = canvas;
            return;
          }
          page.canvas = canvas;
          page.el.append(canvas);
          page.marks = div('pk-rd-marks', page.el);
          page.notes = div('pk-rd-notes', page.el);
          drawMarks(page);
          await drawText(page, pdf, session);
        } catch (err) {
          if (err?.name === 'RenderingCancelledException' || opened !== session) return;
          page.drawnAt = 0;
          console.warn('[reader] page', page.n, err);
        }
      }

      async function content(page) {
        page.content ||= pdfPage(page).then((pdf) => pdf.getTextContent());
        return page.content;
      }

      async function drawText(page, pdf, session) {
        const text = await content(page);
        if (opened !== session || !page.canvas) return;
        const layer = div('textLayer', page.el);
        page.textLayer = new opened.pdfjs.TextLayer({ textContentSource: text, container: layer, viewport: pdf.getViewport({ scale: scale() }) });
        await page.textLayer.render();
        if (opened !== session || !page.canvas) return;
        // Dragging below the last line would otherwise select the whole page.
        div('endOfContent', layer);
        drawMarks(page);
        await drawLinks(page, pdf, session);
      }

      async function drawLinks(page, pdf, session) {
        const links = (await pdf.getAnnotations()).filter((a) => a.subtype === 'Link' && (/^https?:/i.test(a.url || '') || a.dest));
        if (opened !== session || !page.canvas || !links.length) return;
        const box = pdf.getViewport({ scale: 1 });
        for (const link of links) {
          const [x1, y1] = box.convertToViewportPoint(link.rect[0], link.rect[1]);
          const [x2, y2] = box.convertToViewportPoint(link.rect[2], link.rect[3]);
          const el = document.createElement('a');
          el.className = 'pk-rd-link';
          el.href = '#';
          el.title = link.url || 'Go to this place in the document';
          place(el, { x: Math.min(x1, x2) / box.width, y: Math.min(y1, y2) / box.height, w: Math.abs(x2 - x1) / box.width, h: Math.abs(y2 - y1) / box.height });
          el.addEventListener('click', (e) => {
            e.preventDefault();
            if (link.url) appCtx.polykit.window.openExternal(link.url);
            else goToDest(link.dest);
          });
          page.el.append(el);
        }
      }

      function measure(page, pdf) {
        const { width, height } = pdf.getViewport({ scale: 1 });
        if (page.w === width && page.h === height) return;
        const at = anchor();
        Object.assign(page, { w: width, h: height });
        size(page);
        if (at && at.page.n > page.n) restore(at);
      }

      /* ---------------------------------------------------------- highlights and search hits */

      function drawMarks(page) {
        if (!page.marks) return;
        const out = [];
        const notes = [];
        for (const h of highlights) {
          if (h.type === 'note') {
            if (h.rects[0].p === page.n) notes.push(noteEl(h));
            continue;
          }
          const own = h.rects.filter((r) => r.p === page.n);
          own.forEach((r, i) => {
            const el = place(div(`pk-rd-mark is-${h.type}`), r);
            el.dataset.color = h.color;
            el.dataset.highlight = h.id;
            if (h.id === flashing) el.classList.add('is-flash');
            if (h.note && i === own.length - 1) el.classList.add('has-note');
            out.push(el);
          });
        }
        hits.list.forEach((hit, i) => {
          if (hit.p !== page.n) return;
          for (const r of hitRects(page, hit)) {
            const el = place(div('pk-rd-hit'), r);
            if (i === hits.at) el.classList.add('is-current');
            out.push(el);
          }
        });
        page.marks.replaceChildren(...out);
        page.notes.replaceChildren(...notes);
      }

      /** A note is as wide as its rectangle and as tall as its text. */
      function placeNote(el, r) {
        el.style.left = `${r.x * 100}%`;
        el.style.top = `${r.y * 100}%`;
        el.style.width = `${r.w * 100}%`;
        return el;
      }
      function noteEl(h) {
        const el = placeNote(div('pk-rd-note'), h.rects[0]);
        el.dir = 'auto';
        el.textContent = h.note;
        el.dataset.color = h.color;
        el.dataset.highlight = h.id;
        if (h.id === flashing) el.classList.add('is-flash');
        return el;
      }

      const drawAllMarks = () => pages.forEach(drawMarks);

      function shares(page, boxes) {
        const frame = page.el.getBoundingClientRect();
        return Geometry.mergeLines(boxes.map((b) => ({ x: b.left - frame.left, y: b.top - frame.top, w: b.width, h: b.height })))
          .map((b) => {
            const x = Math.max(0, b.x / frame.width);
            const y = Math.max(0, b.y / frame.height);
            return { p: page.n, x, y, w: Math.min(1 - x, b.w / frame.width), h: Math.min(1 - y, b.h / frame.height) };
          })
          .filter((r) => r.w > 0 && r.h > 0);
      }

      function hitRects(page, hit) {
        const divs = page.textLayer?.textDivs || [];
        const range = document.createRange();
        const set = (which, { item, offset }) => {
          const node = divs[item]?.firstChild;
          if (!node) return false;
          range[which](node, Math.min(offset, node.length));
          return true;
        };
        if (!set('setStart', hit.start) || !set('setEnd', hit.end)) return [];
        return shares(page, [...range.getClientRects()]);
      }

      /** Finds text in the whole document. Resolves with the number of matches; a newer search stops this one. */
      async function find(query) {
        const session = opened;
        const search = { list: [], at: -1 };
        hits = search;
        if (query.trim()) {
          for (const page of pages) {
            const { items } = await content(page);
            if (opened !== session || hits !== search) return null;
            const { text, starts } = Geometry.pageText(items);
            for (const { from, to } of Geometry.findAll(text, query)) {
              search.list.push({ p: page.n, start: Geometry.locate(starts, items, from), end: Geometry.locate(starts, items, to) });
            }
          }
        }
        drawAllMarks();
        if (!search.list.length) return 0;
        const first = search.list.findIndex((h) => h.p >= current);
        await showHit(first < 0 ? 0 : first);
        return search.list.length;
      }

      async function showHit(index) {
        const { list } = hits;
        if (!list.length) return -1;
        hits.at = (index + list.length) % list.length;
        const page = pages[list[hits.at].p - 1];
        if (!page.textLayer) {
          goTo(page.n);
          await draw(page);
        }
        drawAllMarks();
        const [rect] = hitRects(page, list[hits.at]);
        if (rect) goTo(page.n, rect.y, { margin: 0.35 });
        return hits.at;
      }

      /* ---------------------------------------------------------- moving */

      function goTo(n, y = 0, { smooth = false, margin = 0, onlyIfHidden = false } = {}) {
        const page = pages[Math.min(pages.length, Math.max(1, n)) - 1];
        if (!page) return;
        const spot = page.el.offsetTop + y * page.el.offsetHeight;
        if (onlyIfHidden && spot > scroller.scrollTop && spot < scroller.scrollTop + scroller.clientHeight * 0.8) return;
        const top = page.el.offsetTop - PAGE_GAP / 2 + y * page.el.offsetHeight - margin * scroller.clientHeight;
        scroller.scrollTo({ top: y ? top : page.el.offsetTop - PAGE_GAP / 2, behavior: smooth ? 'smooth' : 'instant' });
      }

      async function goToDest(dest) {
        handlers.onNavigate?.();
        const target = typeof dest === 'string' ? await opened.pdf.getDestination(dest) : dest;
        if (!Array.isArray(target)) return;
        const n = typeof target[0] === 'object' ? (await opened.pdf.getPageIndex(target[0])) + 1 : Number(target[0]) + 1;
        const page = pages[n - 1];
        if (!page) return;
        let y = 0;
        if (target[1]?.name === 'XYZ' && Number.isFinite(target[3])) {
          const view = (await pdfPage(page)).getViewport({ scale: 1 });
          y = Math.max(0, view.convertToViewportPoint(0, target[3])[1] / view.height);
        }
        goTo(n, y);
      }

      /** Scrolls to a highlight and makes it blink once. */
      function reveal(highlight) {
        const [rect] = highlight.rects;
        goTo(rect.p, rect.y, { margin: 0.3 });
        // A page still being drawn picks it up when its marks appear.
        flashing = highlight.id;
        if (pages[rect.p - 1]) drawMarks(pages[rect.p - 1]);
      }
      column.addEventListener('animationend', (e) => {
        if (e.target.dataset.highlight === flashing) flashing = null;
        e.target.classList.remove('is-flash');
      });

      function scrolled() {
        const middle = scroller.scrollTop + scroller.clientHeight * 0.4;
        const page = pages.find((p) => p.el.offsetTop + p.el.offsetHeight >= middle) || pages[pages.length - 1];
        if (page && page.n !== current) {
          current = page.n;
          handlers.onPage?.(current);
        }
        drawVisible();
        handlers.onScroll?.();
      }

      /* ---------------------------------------------------------- selecting */

      const pageOfNode = (node) => {
        const el = (node?.nodeType === 1 ? node : node?.parentElement)?.closest?.('.pk-rd-page');
        return el && column.contains(el) ? pages[Number(el.dataset.page) - 1] : null;
      };

      /** The selected text of the document, or null: { text, rects, box } with `box` on screen. */
      function selection() {
        const sel = pkRoot.getSelection();
        if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
        const range = sel.getRangeAt(0);
        const first = pageOfNode(range.startContainer);
        if (!first) return null;
        const last = pageOfNode(range.endContainer) || first;
        const rects = [];
        for (const page of pages.slice(first.n - 1, last.n)) {
          const layer = page.el.querySelector('.textLayer');
          if (!layer) continue;
          const part = document.createRange();
          part.selectNodeContents(layer);
          if (page === first) part.setStart(range.startContainer, range.startOffset);
          if (page === last && pageOfNode(range.endContainer)) part.setEnd(range.endContainer, range.endOffset);
          // Whole elements in a range also report their own box, so only the text itself is measured.
          const walker = document.createTreeWalker(layer, NodeFilter.SHOW_TEXT);
          const boxes = [];
          while (walker.nextNode()) {
            const node = walker.currentNode;
            if (!part.intersectsNode(node)) continue;
            const piece = document.createRange();
            piece.setStart(node, node === part.startContainer ? part.startOffset : 0);
            piece.setEnd(node, node === part.endContainer ? part.endOffset : node.length);
            boxes.push(...piece.getClientRects());
          }
          rects.push(...shares(page, boxes));
        }
        const text = Geometry.cleanText(sel.toString());
        if (!text || !rects.length) return null;
        const at = pages[rects[rects.length - 1].p - 1].el.getBoundingClientRect();
        const end = rects[rects.length - 1];
        return { text, rects, box: { left: at.left + end.x * at.width, top: at.top + end.y * at.height, width: end.w * at.width, height: end.h * at.height } };
      }

      const clearSelection = () => pkRoot.getSelection()?.removeAllRanges();

      /** Where a rectangle of the document is on screen now. */
      function screenBox(rect) {
        const at = pages[rect.p - 1]?.el.getBoundingClientRect();
        return at && { left: at.left + rect.x * at.width, top: at.top + rect.y * at.height, width: rect.w * at.width, height: rect.h * at.height };
      }

      function dragArea(event, page) {
        event.preventDefault();
        clearSelection();
        const frame = page.el.getBoundingClientRect();
        const clampTo = (value, max) => Math.min(max, Math.max(0, value));
        const point = (e) => ({ x: clampTo(e.clientX - frame.left, frame.width), y: clampTo(e.clientY - frame.top, frame.height) });
        const start = point(event);
        const box = div('pk-rd-area', page.el);
        let rect = null;
        const move = (e) => {
          const now = point(e);
          rect = { left: Math.min(start.x, now.x), top: Math.min(start.y, now.y), width: Math.abs(now.x - start.x), height: Math.abs(now.y - start.y) };
          place(box, { x: rect.left / frame.width, y: rect.top / frame.height, w: rect.width / frame.width, h: rect.height / frame.height });
        };
        const stop = (e) => {
          document.removeEventListener('pointermove', move);
          document.removeEventListener('pointerup', stop);
          document.removeEventListener('pointercancel', stop);
          box.remove();
          if (e.type !== 'pointerup' || !rect || rect.width < MIN_AREA_PX || rect.height < MIN_AREA_PX) return;
          handlers.onArea?.({ p: page.n, x: rect.left / frame.width, y: rect.top / frame.height, w: rect.width / frame.width, h: rect.height / frame.height });
        };
        document.addEventListener('pointermove', move);
        document.addEventListener('pointerup', stop);
        document.addEventListener('pointercancel', stop);
      }

      const noteAt = (target) => highlights.find((h) => h.id === target.closest('.pk-rd-note')?.dataset.highlight);
      column.addEventListener('dblclick', (e) => {
        const note = noteAt(e.target);
        if (note) handlers.onEditNote?.(note);
      });
      // On click, not on the press: the press would take the focus away from the note again.
      column.addEventListener('click', (e) => {
        const page = pageOfNode(e.target);
        if (tool !== 'note' || !page || noteAt(e.target) || e.target.closest('textarea, .pk-rd-link')) return;
        const frame = page.el.getBoundingClientRect();
        handlers.onPlace?.({ p: page.n, x: (e.clientX - frame.left) / frame.width, y: (e.clientY - frame.top) / frame.height });
      });
      column.addEventListener('pointerdown', (e) => {
        const page = pageOfNode(e.target);
        if (e.button !== 0 || !page || e.target.closest('.pk-rd-link')) return;
        if (e.target.closest('textarea')) return;
        const modifier = pkRoot.PolyKitPlatform?.isMac?.() ? e.metaKey : e.ctrlKey;
        if (tool === 'area' || modifier) {
          dragArea(e, page);
          return;
        }
        const note = noteAt(e.target);
        if (note) {
          e.preventDefault();
          clearSelection();
          handlers.onNote?.(note, e);
          return;
        }
        if (tool === 'note') return;
        selecting = true;
        column.classList.add('is-selecting');
      });
      document.addEventListener('pointerup', (e) => {
        if (!selecting) return;
        selecting = false;
        column.classList.remove('is-selecting');
        // The browser settles a click's selection after this event.
        setTimeout(() => {
          if (selection()) {
            handlers.onSelect?.();
            return;
          }
          const page = pageOfNode(e.target);
          if (!page) return;
          const frame = page.el.getBoundingClientRect();
          const hit = Geometry.highlightAt(highlights.filter((h) => h.type !== 'note'), page.n, (e.clientX - frame.left) / frame.width, (e.clientY - frame.top) / frame.height);
          handlers.onHighlight?.(hit, hit && screenBox(hit.rects.filter((r) => r.p === page.n).pop()));
        }, 0);
      });

      /** A part of a page as a sharp picture: { blob, width, height }. */
      async function crop(rect) {
        const pdf = await pdfPage(pages[rect.p - 1]);
        const base = pdf.getViewport({ scale: 1 });
        const wanted = Math.min(CROP_SCALE, MAX_CROP_SIDE / Math.max(rect.w * base.width, rect.h * base.height));
        const width = Math.max(1, Math.round(rect.w * base.width * wanted));
        const height = Math.max(1, Math.round(rect.h * base.height * wanted));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        await pdf.render({
          canvas,
          viewport: pdf.getViewport({ scale: wanted, offsetX: -rect.x * base.width * wanted, offsetY: -rect.y * base.height * wanted }),
          background: 'white',
        }).promise;
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
        return { blob, width, height };
      }

      /** A small picture of a page for the pages list. */
      async function thumbnail(n, width) {
        const pdf = await pdfPage(pages[n - 1]);
        const canvas = document.createElement('canvas');
        const viewport = pdf.getViewport({ scale: (width * 2) / pdf.getViewport({ scale: 1 }).width });
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        await pdf.render({ canvas, viewport }).promise;
        return canvas;
      }

      /* ---------------------------------------------------------- documents */

      async function load(session, { page = 1, marks = [] } = {}) {
        clear();
        opened = session;
        highlights = marks;
        const first = (await session.pdf.getPage(1)).getViewport({ scale: 1 });
        if (opened !== session) return;
        pages = Array.from({ length: session.pdf.numPages }, (_, i) => {
          const el = div('pk-rd-page', column);
          el.dataset.page = String(i + 1);
          return { n: i + 1, el, w: first.width, h: first.height, drawnAt: 0 };
        });
        current = Math.min(pages.length, Math.max(1, page));
        if (fit) zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, fitted()));
        pages.forEach(size);
        handlers.onZoom?.(zoom, fit);
        handlers.onPage?.(current);
        if (current > 1) goTo(current);
        drawVisible();
        measureAll(session);
      }

      /** The real size of every page, behind the first draw; most documents have one size. */
      async function measureAll(session) {
        for (const p of pages) {
          const pdf = await pdfPage(p).catch(() => null);
          if (opened !== session) return;
          if (pdf) measure(p, pdf);
        }
        drawVisible();
      }

      function clear() {
        const old = opened;
        opened = null;
        pages.forEach(release);
        column.replaceChildren();
        pages = [];
        highlights = [];
        hits = { list: [], at: -1 };
        old?.close();
      }

      scroller.addEventListener('scroll', scrolled, { passive: true });
      scroller.addEventListener('wheel', (e) => {
        if (!e.ctrlKey && !e.metaKey) return;
        e.preventDefault();
        e.stopPropagation();
        setZoom(zoom * Math.exp(-e.deltaY / 400));
      }, { passive: false });
      if (pkRoot.ResizeObserver) {
        new pkRoot.ResizeObserver(() => {
          if (!opened || !scroller.clientWidth) return;
          if (fit) applyZoom(fitted());
          drawVisible();
        }).observe(scroller);
      }

      return {
        scroller,
        load,
        clear,
        setZoom,
        setFit,
        zoom: () => zoom,
        fit: () => fit,
        page: () => current,
        pageCount: () => pages.length,
        goTo,
        goToDest,
        reveal,
        find,
        showHit,
        hitCount: () => hits.list.length,
        hitIndex: () => hits.at,
        selection,
        clearSelection,
        screenBox,
        crop,
        thumbnail,
        outline: () => opened?.pdf.getOutline().catch(() => null),
        setHighlights(list) {
          highlights = list;
          drawAllMarks();
        },
        setTool(name) {
          tool = name;
          column.dataset.tool = name;
        },
        pageEl: (n) => pages[n - 1]?.el,
        placeNote,
      };
    }

    return { create };
  });
  if (typeof module !== 'undefined' && module.exports) module.exports = { name: 'readerViewer', factory };
})(typeof window !== 'undefined' ? window : globalThis);

// PolyKit renderer feature: the document reader. It shows a PDF, or a Word or PowerPoint file turned into one, beside
// the open note or over the whole workspace, and keeps highlights that notes can cite. Course materials, the
// citations in notes and addons (api.documents) all open documents here.
(function attachPolyKitFeatureReader(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../core/features.js');
  const PANEL_ROOM_PX = 640; // beside notes with less than this, the side panel starts closed and opens over the page (78-reader.css)
  const PREFS = { share: 'polykit_reader_share', side: 'polykit_reader_side', dark: 'polykit_reader_dark', color: 'polykit_reader_color', panel: 'polykit_reader_panel', fit: 'polykit_reader_fit', noScan: 'polykit_reader_scan_dismissed' };
  const MIN_SHARE = 0.28;
  const MAX_SHARE = 0.72;
  const POSITION_DELAY = 800;
  const ZOOM_STEP = 1.2;
  // Below this much room for the note and the document together, the notes sidebar steps aside.
  const ROOMY_PX = 1040;
  const MAX_DISMISSED = 60;

  const factory = pkRegistry.define('reader', function createReaderFeature(appCtx) {
    const { polykit, state, $, toast, prefs } = appCtx;
    const Docs = pkRoot.PolyKitSourceDocs;
    const icon = (name, size = 16) => pkRoot.PolyKitIcons.svg(name, size);
    for (const name of ['readerEngine', 'readerViewer', 'readerPopup', 'readerPanel', 'readerCite', 'readerHistory', 'readerPageNotes', 'readerOcr', 'readerDivider']) pkRoot.PolyKitFeatures.create(name, appCtx);
    const parts = appCtx.features;

    let ui = null;
    let current = null; // { source, citations }
    let request = null; // what was last asked for, for Try again
    let mode = null; // 'dock' | 'full'
    let ticket = 0;
    let positionTimer = null;
    let findTimer = null;
    let tool = 'select'; // 'highlight' stays on; 'note' and 'area' are for one use
    let back = null; // the page and place a link inside the document was followed from

    const pref = (key, fallback) => prefs?.get(PREFS[key]) ?? fallback;
    const flag = (key) => pref(key, '0') === '1';
    const color = () => (Docs.COLORS.includes(pref('color')) ? pref('color') : Docs.COLORS[0]);

    /* ------------------------------------------------------------ the shell */

    const button = (act, name, label, extra = '') => `<button type="button" class="pk-rd-btn" data-act="${act}" title="${label}" aria-label="${label}"${extra}>${icon(name)}</button>`;

    function build() {
      const mod = pkRoot.PolyKitPlatform.isMac() ? '⌘' : 'Ctrl';
      const el = document.createElement('section');
      el.className = 'pk-reader';
      el.setAttribute('aria-label', 'Document');
      el.innerHTML = `
        <div class="pk-rd-resizer" role="separator" aria-orientation="vertical" aria-label="Resize the document" tabindex="0"></div>
        <header class="pk-rd-head">
          <button type="button" class="pk-rd-name" data-act="switch" title="Switch document" aria-haspopup="menu"><span class="pk-rd-name-icon">${icon('file')}</span><span class="pk-rd-name-text" dir="auto"></span>${icon('down', 13)}</button>
          <div class="pk-rd-layout" role="group" aria-label="Layout">
            ${button('dock', 'split', 'Beside notes', ' aria-pressed="false"')}${button('full', 'full', 'Full page', ' aria-pressed="false"')}
          </div>
          ${button('menu', 'more', 'More', ' aria-haspopup="menu"')}${button('close', 'close', 'Close document')}
        </header>
        <div class="pk-rd-tools" role="toolbar" aria-label="Document tools">
          ${button('panel', 'panel', 'Highlights, contents and pages', ' aria-pressed="false"')}
          <span class="pk-rd-line"></span>
          ${button('select', 'select', 'Select: pick text, then choose what to do with it', ' aria-pressed="true"')}
          ${button('highlight', 'marker', 'Highlight: marks text as soon as you drag over it (H)', ' aria-pressed="false"')}
          <button type="button" class="pk-rd-btn pk-rd-color" data-act="color" title="Colour" aria-label="Colour" aria-haspopup="true"></button>
          ${button('note', 'note', 'Write a note on the page (N)', ' aria-pressed="false"')}
          ${button('area', 'area', `Capture an area as a picture (or hold ${mod} and drag)`, ' aria-pressed="false"')}
          <span class="pk-rd-line"></span>
          ${button('undo', 'undo', `Undo (${mod}+Z)`, ' disabled')}${button('redo', 'redo', pkRoot.PolyKitPlatform.isMac() ? 'Redo (⇧⌘Z)' : 'Redo (Ctrl+Y)', ' disabled')}
          <span class="pk-rd-gap"></span>
          <span class="pk-rd-zooms">${button('zoomOut', 'minus', 'Zoom out')}<button type="button" class="pk-rd-zoom" data-act="zoomMenu" title="Zoom" aria-haspopup="menu">100%</button>${button('zoomIn', 'plus', 'Zoom in')}</span>
          ${button('find', 'search', `Find in document (${mod}+F)`, ' aria-pressed="false"')}
        </div>
        <form class="pk-rd-find hidden" role="search">
          <input type="search" class="input" aria-label="Find in document" placeholder="Find in document" />
          <span class="pk-rd-find-count" role="status"></span>
          ${button('findPrev', 'up', 'Previous match')}${button('findNext', 'down', 'Next match')}${button('findClose', 'close', 'Close search')}
        </form>
        <div class="pk-rd-notice hidden" role="status"></div>
        <div class="pk-rd-body">
          <aside class="pk-rd-panel hidden"></aside>
          <div class="pk-rd-stage">
            <div class="pk-rd-state hidden" role="status"></div>
            <button type="button" class="pk-rd-back hidden" data-act="back">${icon('undo', 14)} Back</button>
            <label class="pk-rd-page-badge" title="Go to page"><input type="text" inputmode="numeric" aria-label="Page" value="1" /><span class="pk-rd-page-total"></span></label>
          </div>
        </div>`;
      const q = (selector) => el.querySelector(selector);
      const viewer = parts.readerViewer.create(q('.pk-rd-stage'), { onPage, onZoom, onSelect, onHighlight, onArea, onPlace, onNote, onEditNote, onScroll: () => popup.close(), onNavigate: rememberPlace });
      const popup = parts.readerPopup.create(el);
      const panel = parts.readerPanel.create(q('.pk-rd-panel'), {
        viewer: () => viewer,
        goTo: (n) => viewer.goTo(n),
        goToDest: viewer.goToDest,
        reveal: viewer.reveal,
        cite,
        link: citeLink,
        pictureUrl,
        openNote: ({ kind, id }) => {
          if (mode === 'full') dock();
          parts.notebook.openDoc({ kind, id });
        },
      });
      const history = parts.readerHistory.create({
        write: (highlight) => saveHighlight(highlight, { step: false }),
        erase: async (id) => apply(await ask('removeHighlight', { sourceId: current.source.id, highlightId: id })),
        onChange: () => {
          q('[data-act="undo"]').disabled = !history.canUndo();
          q('[data-act="redo"]').disabled = !history.canRedo();
        },
      });
      const notes = parts.readerPageNotes.create({ pageEl: viewer.pageEl, place: viewer.placeNote });
      ui = { el, q, viewer, popup, panel, history, notes };
      ui.el.classList.toggle('is-dark-pages', flag('dark'));
      q('.pk-rd-panel').classList.toggle('hidden', !flag('panel'));
      wire();
      syncButtons();
      return ui;
    }

    const press = (act, on) => ui.q(`[data-act="${act}"]`)?.setAttribute('aria-pressed', String(on));

    function syncButtons() {
      press('dock', mode === 'dock');
      press('full', mode === 'full');
      press('panel', !ui.q('.pk-rd-panel').classList.contains('hidden'));
      for (const name of ['select', 'highlight', 'note', 'area']) press(name, tool === name);
      ui.q('.pk-rd-color').dataset.color = color();
      press('find', !ui.q('.pk-rd-find').classList.contains('hidden'));
    }

    /** A message over the pages, or none. `actions`: [{ label, primary, run }]. */
    function message(text, { busy = false, actions = [] } = {}) {
      const box = ui.q('.pk-rd-state');
      box.classList.toggle('hidden', !text);
      box.classList.toggle('is-busy', busy);
      box.replaceChildren();
      if (!text) return;
      if (busy) box.append(Object.assign(document.createElement('span'), { className: 'pk-rd-spinner' }));
      box.append(Object.assign(document.createElement('p'), { textContent: text }));
      for (const { label, primary, run } of actions) {
        const b = Object.assign(document.createElement('button'), { type: 'button', className: `btn btn-sm${primary ? ' btn-primary' : ''}`, textContent: label });
        b.addEventListener('click', run);
        box.append(b);
      }
    }

    function notice(text, actions = []) {
      const bar = ui.q('.pk-rd-notice');
      bar.classList.toggle('hidden', !text);
      bar.classList.remove('is-progress');
      bar.replaceChildren(Object.assign(document.createElement('span'), { textContent: text }));
      for (const { label, run } of actions) {
        const b = Object.assign(document.createElement('button'), { type: 'button', className: 'btn btn-xs', textContent: label });
        b.addEventListener('click', () => {
          notice('');
          run?.();
        });
        bar.append(b);
      }
    }

    /* ------------------------------------------------------------ where it sits */

    function applyShare(share = Number(pref('share', '0.5'))) {
      const clean = Math.min(MAX_SHARE, Math.max(MIN_SHARE, Number.isFinite(share) ? share : 0.5));
      const layout = $('study-section-notes').style;
      layout.setProperty('--reader-part', `${clean * 100}fr`);
      layout.setProperty('--note-part', `${(1 - clean) * 100}fr`);
      ui.q('.pk-rd-resizer').setAttribute('aria-valuenow', String(Math.round(clean * 100)));
      return clean;
    }

    function showPanel(on) {
      ui.q('.pk-rd-panel').classList.toggle('hidden', !on);
      ui.panel.draw();
    }

    function dock() {
      mode = 'dock';
      document.querySelector('.main-column')?.classList.remove('pk-reader-open');
      const notes = $('study-section-notes');
      ui.el.classList.remove('is-full');
      ui.el.classList.toggle('is-left', pref('side', 'right') === 'left');
      notes.append(ui.el);
      applyShare();
      if (state.view !== 'study') appCtx.api.switchView('study');
      if (parts.notebook.section() !== 'notes') parts.notebook.show('notes');
      parts.notebook.makeRoom(true, ROOMY_PX);
      showPanel(flag('panel') && ui.el.clientWidth >= PANEL_ROOM_PX);
      syncButtons();
    }

    function full() {
      mode = 'full';
      ui.el.classList.add('is-full');
      const column = document.querySelector('.main-column');
      column.append(ui.el);
      column.classList.add('pk-reader-open');
      parts.notebook.makeRoom(false);
      showPanel(flag('panel'));
      syncButtons();
    }

    /** Another screen was opened: a document over the workspace closes, one beside the notes stays with them. */
    function viewChanged() {
      if (mode === 'full') close();
    }

    function close() {
      if (!mode) return;
      savePosition(true);
      finishNote();
      ticket += 1;
      mode = null;
      current = null;
      ui.popup.close();
      closeFind();
      ui.viewer.clear();
      ui.panel.update(null, []);
      ui.el.remove();
      document.querySelector('.main-column')?.classList.remove('pk-reader-open');
      parts.notebook.makeRoom(false);
    }

    /* ------------------------------------------------------------ opening */

    const isConverted = (name) => Docs.isDocument(name) && Docs.extensionOf(name) !== 'pdf';

    /**
     * `what`: { sourceId } | { target, key } (a note's material) | { material } (a course file).
     * `beside`: true for beside the notes, false for the whole workspace; left out, the reader decides.
     * `anchor`: { highlightId } or { page } to go to. `name` is shown while it loads.
     * Resolves true once the document is on screen.
     */
    async function open(what, { beside, anchor = null, name = '', latest = false, reload = false } = {}) {
      if (!ui) build();
      const same = current && what.sourceId === current.source.id && !latest && !reload;
      const inNotes = state.view === 'study' && parts.notebook.section() === 'notes';
      // One left open beside the notes is out of sight on every other screen, so there it takes the workspace.
      const place = beside === undefined ? (inNotes ? mode || 'dock' : 'full') : beside ? 'dock' : 'full';
      if (place !== mode) (place === 'dock' ? dock : full)();
      if (same) return goToAnchor(anchor);
      savePosition(true);
      finishNote();
      const mine = ++ticket;
      const before = current?.source.id;
      request = { what, options: { beside, anchor, name } };
      current = null;
      back = null;
      ui.popup.close();
      closeFind();
      ui.viewer.clear();
      ui.panel.update(null, []);
      ui.q('.pk-rd-back').classList.add('hidden');
      ui.q('.pk-rd-name-text').textContent = name || 'Document';
      ui.q('.pk-rd-page-badge').classList.add('hidden');
      notice('');
      message(isConverted(name) ? 'Preparing the pages. The first time can take a few seconds…' : 'Opening…', { busy: true });
      const res = await polykit.reader.open({ ...what, latest }).catch((err) => ({ success: false, message: err.message }));
      if (mine !== ticket) return false;
      let session;
      try {
        if (!res.success) throw new Error(res.message);
        session = await parts.readerEngine.open(res.data);
      } catch (err) {
        if (mine === ticket) failed(err, res.source);
        return false;
      }
      if (mine !== ticket) {
        session.close();
        return false;
      }
      message('');
      current = { source: res.source, citations: [] };
      if (before !== res.source.id || latest) ui.history.clear();
      setTool('select');
      ui.q('.pk-rd-name-text').textContent = res.source.name;
      ui.q('.pk-rd-name').title = `${res.source.name} (switch document)`;
      ui.q('.pk-rd-page-total').textContent = `/ ${session.pdf.numPages}`;
      ui.q('.pk-rd-page-badge').classList.remove('hidden');
      if (res.outdated) {
        notice('The course has a newer version of this document.', [
          { label: 'Use it', run: () => open({ sourceId: res.source.id }, { latest: true, name: res.source.name }) },
          { label: 'Keep this one' },
        ]);
      }
      showOcr(res.source.id);
      ui.viewer.setFit(pref('fit', 'width') === 'page' ? 'page' : 'width');
      ui.panel.update(res.source, []);
      refreshCitations();
      try {
        await ui.viewer.load(session, { page: res.source.page, marks: res.source.highlights });
      } catch (err) {
        if (mine === ticket) failed(err, res.source);
        return false;
      }
      if (mine !== ticket) return false;
      if (mode === 'full') ui.viewer.scroller.focus({ preventScroll: true });
      offerOcr(session, res.source, mine);
      return goToAnchor(anchor);
    }

    function failed(err, source) {
      message(err.message || 'This document could not be opened.', {
        actions: [
          ...(source ? [{ label: 'Open in default app', run: () => external(source.id) }] : []),
          { label: 'Try again', primary: true, run: () => request && open(request.what, request.options) },
        ],
      });
    }

    function goToAnchor(anchor) {
      if (!anchor || !current) return true;
      if (anchor.highlightId) {
        const highlight = current.source.highlights.find((h) => h.id === anchor.highlightId);
        if (!highlight) {
          toast('That highlight was deleted. Here is its document.');
          return true;
        }
        ui.viewer.reveal(highlight);
      } else if (anchor.page) ui.viewer.goTo(anchor.page);
      return true;
    }

    /** Follows a citation. False when the link is not one. */
    function openLink(href) {
      const link = Docs.parseLink(href);
      if (!link) return false;
      const anchor = link.highlightId ? { highlightId: link.highlightId } : link.page ? { page: link.page } : null;
      open({ sourceId: link.sourceId }, { anchor });
      return true;
    }

    const ask = (channel, payload) => polykit.reader[channel](payload).catch((err) => ({ success: false, message: err.message }));

    async function external(id = current?.source.id) {
      const res = await ask('external', { sourceId: id });
      if (!res.success) toast(res.message);
    }

    /* ------------------------------------------------------------ highlights */

    function apply(res) {
      if (!res?.success) {
        toast(res?.message || 'That did not work');
        return false;
      }
      if (current?.source.id !== res.source.id) return true;
      current.source = res.source;
      ui.viewer.setHighlights(res.source.highlights);
      ui.panel.update(res.source);
      return true;
    }

    /** Saves a new or changed highlight. `step`: whether it can be undone. */
    async function saveHighlight(highlight, { step = true, sourceId = current.source.id } = {}) {
      const here = current?.source.id === sourceId;
      const before = here ? current.source.highlights.find((h) => h.id === highlight.id) || null : null;
      const saved = apply(await ask('saveHighlight', { sourceId, highlight }));
      if (saved && step && here) ui.history.record(before, highlight);
      return saved;
    }

    const newHighlight = (type, rects, more = {}) => ({ id: Docs.makeId(), type, color: color(), rects, text: '', note: '', createdAt: new Date().toISOString(), ...more });

    /** Makes a highlight of the selected text. Resolves with it, or null. */
    async function highlightSelection(selected, tint = color()) {
      const highlight = newHighlight('text', selected.rects, { color: tint, text: selected.text });
      ui.viewer.clearSelection();
      return (await saveHighlight(highlight)) ? highlight : null;
    }

    const lastBox = (highlight) => ui.viewer.screenBox(highlight.rects[highlight.rects.length - 1]);

    async function onSelect() {
      const selected = ui.viewer.selection();
      if (!selected) return;
      if (tool === 'highlight') {
        await highlightSelection(selected);
        return;
      }
      const then = (fn) => async () => {
        ui.popup.close();
        const made = await highlightSelection(selected);
        if (made) await fn(made);
      };
      ui.popup.open(selected.box, {
        items: ['colors', 'line',
          { name: 'quote', label: 'Highlight, and add the text to the open note with a link to it', text: 'Add to note', run: then(cite) },
          { name: 'link', label: 'Highlight, and add only a link to it to the open note', text: 'Link only', run: then(citeLink) },
          { name: 'card', label: 'Make a flashcard', run: then(flashcard) },
          { name: 'comment', label: 'Highlight and comment', run: then((made) => comment(made)) },
          { name: 'copy', label: 'Copy text', run: () => { ui.popup.close(); copy(selected.text); } },
        ],
        color: color(),
        onColor: async (tint) => {
          setColor(tint);
          ui.popup.close();
          await highlightSelection(selected, tint);
        },
      });
    }

    function onHighlight(highlight, box) {
      if (highlight) showHighlight(highlight, box);
      else ui.popup.close();
    }

    function showHighlight(highlight, box) {
      const and = (fn) => () => { ui.popup.close(); fn(highlight); };
      ui.active = highlight.id;
      ui.popup.open(box, {
        items: ['colors', 'line',
          { name: 'quote', label: `Add the ${highlight.type === 'area' ? 'picture' : 'text'} to the open note, with a link to this place`, text: 'Add to note', run: and(cite) },
          { name: 'link', label: 'Add only a link to this place to the open note', text: 'Link only', run: and(citeLink) },
          highlight.type === 'area' && { name: 'image', label: 'Copy the picture', run: and(copyPicture) },
          highlight.type !== 'area' && { name: 'card', label: 'Make a flashcard', run: and(flashcard) },
          { name: 'comment', label: highlight.type === 'note' ? 'Edit note' : highlight.note ? 'Edit comment' : 'Comment', run: and(comment) },
          { name: 'copy', label: highlight.type === 'area' ? 'Copy a link to this place, to paste in any note' : 'Copy the text with a link to this place', run: and((h) => copy(parts.readerCite.markdown(current.source, h))) },
          { name: 'trash', label: highlight.type === 'note' ? 'Delete note' : 'Delete highlight', danger: true, run: and(remove) },
        ],
        color: highlight.color,
        note: highlight.type === 'note' ? '' : highlight.note,
        onColor: async (tint) => {
          setColor(tint);
          ui.popup.close();
          await saveHighlight({ ...highlight, color: tint });
        },
        onClosed: () => { ui.active = null; },
      });
    }

    function comment(highlight) {
      if (highlight.type === 'note') {
        onEditNote(highlight);
        return;
      }
      const box = lastBox(highlight);
      if (box) ui.popup.comment(box, { value: highlight.note, onSave: (note) => saveHighlight({ ...highlight, note }) });
    }

    async function remove(highlight) {
      const cited = current.citations.filter((c) => c.highlights.includes(highlight.id));
      if (cited.length && !(await pkRoot.PolyKitSheet.confirm({
        title: highlight.type === 'note' ? 'Delete this note?' : 'Delete this highlight?',
        text: `${cited.length === 1 ? `“${cited[0].title}” cites it` : `${cited.length} notes cite it`}. The text and pictures there stay, but their link will only open the document.`,
        confirmLabel: highlight.type === 'note' ? 'Delete note' : 'Delete highlight',
        danger: true,
      }))) return;
      if (apply(await ask('removeHighlight', { sourceId: current.source.id, highlightId: highlight.id }))) ui.history.record(highlight, null);
    }

    async function copy(text) {
      try {
        await navigator.clipboard.writeText(text);
        toast('Copied');
      } catch {
        toast('Could not copy');
      }
    }

    async function cite(highlight, options) {
      const { source } = current;
      if (mode === 'full') dock();
      if (await parts.readerCite.add(source, highlight, options)) refreshCitations();
    }
    const citeLink = (highlight) => cite(highlight, { linkOnly: true });

    async function copyPicture(highlight) {
      try {
        // Given as a promise, so that the copy still counts as the click's while the picture is drawn.
        const picture = ui.viewer.crop(highlight.rects[0]).then(({ blob }) => blob);
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': picture })]);
        toast('Picture copied');
      } catch {
        toast('Could not copy the picture');
      }
    }

    const pictures = new Map(); // assets/<id> -> its address on this computer
    async function pictureUrl(ref) {
      if (!pictures.has(ref)) {
        const res = await polykit.notebook.assetUrl({ attachmentId: ref.slice('assets/'.length) }).catch(() => null);
        if (!res?.success) return null;
        pictures.set(ref, res.url);
      }
      return pictures.get(ref);
    }

    async function flashcard(highlight) {
      const { source } = current;
      if (mode === 'full') dock();
      if (await parts.readerCite.flashcard(source, highlight)) refreshCitations();
    }

    /** An area becomes a picture, kept as a highlight; the bar beside it offers to put it in the note, or only cite it. */
    async function onArea(rect) {
      const { source } = current;
      setTool('select');
      try {
        const { blob } = await ui.viewer.crop(rect);
        const saved = await polykit.notebook.attachData({ name: `page-${rect.p}.png`, mime: 'image/png', bytes: new Uint8Array(await blob.arrayBuffer()) });
        if (!saved.success) throw new Error(saved.message);
        if (current?.source.id !== source.id) return;
        const highlight = newHighlight('area', [rect], { image: saved.ref });
        if (await saveHighlight(highlight)) showHighlight(highlight, lastBox(highlight));
      } catch (err) {
        toast(err.message || 'That area could not be captured');
      }
    }

    /** A note written on the page where the person clicked. */
    async function onPlace(rect) {
      const sourceId = current.source.id;
      setTool('select');
      const written = await ui.notes.edit(rect, { color: color() });
      if (written) await saveHighlight(newHighlight('note', [written.rect], { note: written.text }), { sourceId });
    }

    async function onEditNote(highlight) {
      const sourceId = current.source.id;
      ui.popup.close();
      // The note itself steps aside while its text is being changed.
      ui.viewer.setHighlights(current.source.highlights.filter((h) => h.id !== highlight.id));
      ui.viewer.goTo(highlight.rects[0].p, highlight.rects[0].y, { margin: 0.3, onlyIfHidden: true });
      const written = await ui.notes.edit(highlight.rects[0], { text: highlight.note, color: highlight.color });
      if (current?.source.id === sourceId) ui.viewer.setHighlights(current.source.highlights);
      if (!written) await remove(highlight);
      else if (written.text !== highlight.note) await saveHighlight({ ...highlight, note: written.text, rects: [written.rect] }, { sourceId });
    }

    /** A press on a note: a drag moves it, a click shows what can be done with it. */
    async function onNote(highlight, event) {
      const moved = await ui.notes.drag(event, highlight.rects[0], event.target);
      if (moved) await saveHighlight({ ...highlight, rects: [moved] });
      else if (current) showHighlight(highlight, lastBox(highlight));
    }

    /** Saves a note that is still being written, before the document goes away. */
    const finishNote = () => ui.q('.pk-rd-note-edit')?.blur();

    function setTool(name) {
      // Choosing the tool in use puts it away.
      tool = tool === name ? 'select' : name;
      ui.popup.close();
      ui.viewer.setTool(tool);
      syncButtons();
    }

    function setColor(tint) {
      prefs?.set(PREFS.color, tint);
      ui.q('.pk-rd-color').dataset.color = tint;
    }

    function colorMenu(anchor) {
      ui.popup.open(anchor.getBoundingClientRect(), {
        items: ['colors'],
        color: color(),
        onColor: (tint) => {
          setColor(tint);
          ui.popup.close();
        },
      });
    }

    /* ------------------------------------------------------------ scanned pages, and a copy to keep */

    const dismissed = () => String(pref('noScan', '')).split(',').filter(Boolean);
    const dismiss = (id) => prefs?.set(PREFS.noScan, [id, ...dismissed().filter((other) => other !== id)].slice(0, MAX_DISMISSED).join(','));

    /** Offers to make a scan's text selectable, once for each document. */
    async function offerOcr(session, source, mine) {
      if (parts.readerOcr.running() || dismissed().includes(source.id)) return;
      const scanned = await parts.readerOcr.looksScanned(session).catch(() => false);
      if (!scanned || mine !== ticket || !ui.q('.pk-rd-notice').classList.contains('hidden')) return;
      notice('This looks like a scan, so its text cannot be selected or searched yet.', [
        { label: 'Make text selectable', run: startOcr },
        { label: 'Not now', run: () => dismiss(source.id) },
      ]);
    }

    /** Shows how far reading the text of this document is, when that is the one being read. */
    function showOcr(sourceId) {
      const running = parts.readerOcr.running();
      if (current?.source.id !== sourceId) return;
      const bar = ui.q('.pk-rd-notice');
      if (running?.sourceId !== sourceId) {
        if (bar.classList.contains('is-progress')) notice('');
      } else if (bar.classList.contains('is-progress')) bar.firstChild.textContent = running.status;
      else {
        notice(running.status, [{ label: 'Cancel', run: running.stop }]);
        bar.classList.add('is-progress');
      }
    }

    async function startOcr() {
      const { source } = current;
      const languages = await parts.readerOcr.ask();
      if (!languages) return;
      const done = await parts.readerOcr.run(source, languages, () => showOcr(source.id));
      if (!done) return;
      // Pages with only a few words on them would look like a scan again.
      dismiss(source.id);
      toast(`You can now select and search the text of “${source.name}”.`);
      if (current?.source.id === source.id) open({ sourceId: source.id }, { reload: true, name: source.name, anchor: { page: ui.viewer.page() }, beside: mode === 'dock' });
    }

    async function saveCopy() {
      const res = await ask('saveCopy', { sourceId: current.source.id });
      if (!res.success) toast(res.message);
      else if (!res.canceled) toast(`Saved ${res.filename}`);
    }

    async function refreshCitations() {
      const id = current?.source.id;
      if (!id) return;
      const res = await polykit.reader.source({ sourceId: id }).catch(() => null);
      if (!res?.success || current?.source.id !== id) return;
      current.citations = res.citations;
      ui.panel.update(current.source, res.citations);
    }

    /** Its highlights changed on another computer, or an addon added some. */
    async function refreshHighlights() {
      const id = current.source.id;
      const res = await polykit.reader.source({ sourceId: id }).catch(() => null);
      if (!res?.success || current?.source.id !== id) return;
      current.source = { ...current.source, highlights: res.source.highlights };
      ui.viewer.setHighlights(res.source.highlights);
      ui.panel.update(current.source, current.citations);
    }

    let citationsTimer = null;
    polykit?.notebook?.onChanged?.((change) => {
      if (change?.kind === 'source' && change.outside && current?.source.id === change.id) refreshHighlights();
      if (!current || change?.kind === 'materials' || change?.kind === 'source') return;
      clearTimeout(citationsTimer);
      citationsTimer = setTimeout(refreshCitations, 1200);
    });

    /* ------------------------------------------------------------ moving, zoom and search */

    function savePosition(now = false) {
      clearTimeout(positionTimer);
      if (!current) return;
      const sourceId = current.source.id;
      const send = () => {
        if (!ui.viewer.pageCount()) return;
        polykit.reader.position({ sourceId, page: ui.viewer.page(), pages: ui.viewer.pageCount() }).catch(() => {});
      };
      if (now) send();
      else positionTimer = setTimeout(send, POSITION_DELAY);
    }

    function onPage(n) {
      const input = ui.q('.pk-rd-page-badge input');
      if (document.activeElement !== input) input.value = String(n);
      input.style.setProperty('--digits', String(Math.max(2, String(ui.viewer.pageCount()).length)));
      ui.panel.setPage(n);
      savePosition();
    }

    function onZoom(zoom) {
      ui.q('.pk-rd-zoom').textContent = `${Math.round(zoom * 100)}%`;
    }

    function rememberPlace() {
      back = ui.viewer.page();
      ui.q('.pk-rd-back').classList.remove('hidden');
    }

    const findOpen = () => !ui.q('.pk-rd-find').classList.contains('hidden');

    function openFind() {
      ui.q('.pk-rd-find').classList.remove('hidden');
      press('find', true);
      const input = ui.q('.pk-rd-find input');
      const selected = ui.viewer.selection();
      if (selected && selected.text.length < 100) {
        input.value = selected.text;
        runFind();
      }
      input.focus();
      input.select();
    }

    function closeFind() {
      const bar = ui.q('.pk-rd-find');
      if (bar.classList.contains('hidden')) return;
      clearTimeout(findTimer);
      bar.classList.add('hidden');
      // The keyboard goes back to the pages, so the reader still hears the next key.
      if (bar.contains(document.activeElement)) ui.viewer.scroller.focus({ preventScroll: true });
      bar.reset();
      ui.q('.pk-rd-find-count').textContent = '';
      press('find', false);
      ui.viewer.find('');
    }

    const showCount = (at) => {
      const total = ui.viewer.hitCount();
      ui.q('.pk-rd-find-count').textContent = total ? `${at + 1} of ${total}` : ui.q('.pk-rd-find input').value.trim() ? 'No matches' : '';
      ui.hit = at;
    };

    async function runFind() {
      const count = await ui.viewer.find(ui.q('.pk-rd-find input').value);
      if (count === null) return;
      showCount(ui.viewer.hitIndex());
    }

    const stepFind = async (by) => {
      if (ui.viewer.hitCount()) showCount(await ui.viewer.showHit(ui.hit + by));
      else runFind();
    };

    /* ------------------------------------------------------------ menus, buttons and keys */

    /** Any document on this computer, with or without a note. */
    async function openFile() {
      const res = await polykit.reader.pick().catch((err) => ({ success: false, message: err.message }));
      if (!res.success) toast(res.message);
      else if (!res.canceled) await open({ sourceId: res.sourceId }, { name: res.name });
    }

    async function switchMenu(anchor) {
      const res = await polykit.reader.recent().catch(() => null);
      const recent = (res?.sources || []).filter((s) => s.id !== current?.source.id).slice(0, 12);
      pkRoot.PolyKitMenu.open({
        anchor,
        label: 'Recent documents',
        items: [
          { label: 'Open a file…', run: openFile },
          ...(recent.length ? [{ divider: true }] : []),
          ...recent.map((s) => ({ label: s.highlights ? `${s.name} (${s.highlights} highlight${s.highlights === 1 ? '' : 's'})` : s.name, run: () => open({ sourceId: s.id }, { name: s.name }) })),
        ],
      });
    }

    function moreMenu(anchor) {
      const ready = Boolean(current);
      pkRoot.PolyKitMenu.open({
        anchor,
        label: 'Document actions',
        items: [
          ...(ready ? [
            { label: 'Copy a link to this page', run: () => copy(`[${current.source.name}, p. ${ui.viewer.page()}](${Docs.linkFor(current.source.id, `p${ui.viewer.page()}`)})`) },
            { label: 'Make scanned text selectable…', run: startOcr },
            { label: current.source.highlights.length ? 'Save a PDF copy with my highlights…' : 'Save a PDF copy…', run: saveCopy },
            { label: 'Open in default app', run: () => external() },
            { divider: true },
          ] : []),
          { label: `${flag('dark') ? '✓ ' : ''}Dark pages`, run: toggleDark },
          ...(mode === 'dock' ? [{ label: pref('side', 'right') === 'left' ? 'Move to the right' : 'Move to the left', run: () => { prefs?.set(PREFS.side, pref('side', 'right') === 'left' ? 'right' : 'left'); dock(); } }] : []),
        ],
      });
    }

    function toggleDark() {
      prefs?.set(PREFS.dark, flag('dark') ? '0' : '1');
      ui.el.classList.toggle('is-dark-pages', flag('dark'));
    }

    function zoomMenu(anchor) {
      const setFit = (fit) => () => {
        prefs?.set(PREFS.fit, fit);
        ui.viewer.setFit(fit);
      };
      pkRoot.PolyKitMenu.open({
        anchor,
        label: 'Zoom',
        items: [
          { label: 'Fit width', run: setFit('width') },
          { label: 'Fit page', run: setFit('page') },
          { divider: true },
          ...[0.5, 0.75, 1, 1.25, 1.5, 2, 3].map((z) => ({ label: `${z * 100}%`, run: () => ui.viewer.setZoom(z) })),
        ],
      });
    }

    const ACTIONS = {
      dock,
      full,
      close,
      switch: switchMenu,
      menu: moreMenu,
      zoomMenu,
      zoomIn: () => ui.viewer.setZoom(ui.viewer.zoom() * ZOOM_STEP),
      zoomOut: () => ui.viewer.setZoom(ui.viewer.zoom() / ZOOM_STEP),
      select: () => tool !== 'select' && setTool('select'),
      highlight: () => setTool('highlight'),
      note: () => setTool('note'),
      area: () => setTool('area'),
      color: colorMenu,
      undo: () => ui.history.undo(),
      redo: () => ui.history.redo(),
      panel: () => {
        const hidden = ui.q('.pk-rd-panel').classList.toggle('hidden');
        prefs?.set(PREFS.panel, hidden ? '0' : '1');
        press('panel', !hidden);
        ui.panel.draw();
      },
      find: () => (findOpen() ? closeFind() : openFind()),
      findNext: () => stepFind(1),
      findPrev: () => stepFind(-1),
      findClose: closeFind,
      back: () => {
        if (back) ui.viewer.goTo(back);
        back = null;
        ui.q('.pk-rd-back').classList.add('hidden');
      },
    };

    const activeHighlight = () => current?.source.highlights.find((h) => h.id === ui.active);

    function onKey(e) {
      const mod = pkRoot.PolyKitPlatform.isMac() ? e.metaKey : e.ctrlKey;
      const typing = e.target.closest?.('input, textarea');
      const finding = Boolean(e.target.closest?.('.pk-rd-find'));
      let run = null;
      if (mod && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'f') run = finding ? closeFind : openFind;
      else if (e.key === 'Escape') {
        if (finding) run = closeFind;
        else if (ui.popup.isOpen()) run = ui.popup.close;
        else if (findOpen()) run = closeFind;
        else if (tool !== 'select') run = () => setTool('select');
      } else if (mod && ['=', '+', '-', '0'].includes(e.key)) run = { '-': ACTIONS.zoomOut, 0: () => ui.viewer.setFit('width') }[e.key] || ACTIONS.zoomIn;
      else if (!typing && mod && !e.altKey && current && ['z', 'y'].includes(e.key.toLowerCase())) run = e.shiftKey || e.key.toLowerCase() === 'y' ? ACTIONS.redo : ACTIONS.undo;
      else if (!typing && !mod && !e.altKey && current) {
        const highlight = activeHighlight();
        if (e.key === 'ArrowRight') run = () => ui.viewer.goTo(ui.viewer.page() + 1);
        else if (e.key === 'ArrowLeft') run = () => ui.viewer.goTo(ui.viewer.page() - 1);
        else if (e.key === 'Delete' && highlight) run = () => { ui.popup.close(); remove(highlight); };
        else if (e.key.toLowerCase() === 'n') run = highlight ? () => comment(highlight) : ACTIONS.note;
        else if (e.key.toLowerCase() === 'h') run = ui.viewer.selection() ? () => { ui.popup.close(); highlightSelection(ui.viewer.selection()); } : ACTIONS.highlight;
      }
      if (!run) return;
      e.preventDefault();
      e.stopPropagation();
      run();
    }

    function wire() {
      const { el, q } = ui;
      el.addEventListener('click', (e) => {
        const button = e.target.closest('[data-act]');
        if (button && !button.closest('.pk-rd-panel')) ACTIONS[button.dataset.act]?.(button);
      });
      el.addEventListener('keydown', onKey);
      // With the keyboard nowhere, the keys are the reader's while it fills the workspace or its search is open.
      document.addEventListener('keydown', (e) => {
        if (e.target !== document.body || !el.getClientRects().length || parts.spotlight.isAnyModalOpen()) return;
        if (mode === 'full' || findOpen()) onKey(e);
      });
      document.addEventListener('pointerdown', (e) => {
        if (ui.popup.isOpen() && !ui.popup.contains(e.target)) ui.popup.close();
      }, true);

      const find = q('.pk-rd-find');
      find.addEventListener('submit', (e) => e.preventDefault());
      find.querySelector('input').addEventListener('input', () => {
        clearTimeout(findTimer);
        findTimer = setTimeout(runFind, 220);
      });
      find.querySelector('input').addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        stepFind(e.shiftKey ? -1 : 1);
      });

      const page = q('.pk-rd-page-badge input');
      page.addEventListener('focus', () => page.select());
      page.addEventListener('blur', () => { page.value = String(ui.viewer.page()); });
      page.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        const n = Number(page.value);
        if (Number.isInteger(n) && n > 0) ui.viewer.goTo(n);
        page.blur();
        ui.viewer.scroller.focus({ preventScroll: true });
      });

      parts.readerDivider.wire({
        el,
        resizer: q('.pk-rd-resizer'),
        note: () => $('nb-main'),
        share: () => Number(pref('share', '0.5')),
        setShare: (share) => prefs?.set(PREFS.share, applyShare(share)),
      });
      pkRoot.addEventListener('beforeunload', () => savePosition(true));
    }

    return {
      open,
      openFile,
      openLink,
      close,
      viewChanged,
      isOpen: () => Boolean(mode),
      current: () => current?.source || null,
      /** Whether a file with this name (or type) opens here. */
      canOpen: (name, mimetype = '') => Docs.isDocument(name) || /^application\/pdf|(?:presentation|wordprocessing)ml/.test(mimetype),
    };
  });
  if (typeof module !== 'undefined' && module.exports) module.exports = { name: 'reader', factory };
})(typeof window !== 'undefined' ? window : globalThis);

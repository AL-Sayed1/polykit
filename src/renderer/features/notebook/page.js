// PolyKit renderer feature: the open note (a page or a journal day) in the block editor, with
// background autosave.
(function attachPolyKitFeatureNotebookPage(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../core/features.js');
  const factory = pkRegistry.define('notebookPage', function createNotebookPageFeature(appCtx) {
    const { polykit, $, toast } = appCtx;
    const Blocks = pkRoot.PolyKitNotebookBlocks;
    const SAVE_DELAY = 1000;

    // { kind, id, revision, saved, baseline, title, parentId, pendingLine, conflict }
    // `saved` is the file; `baseline` is the same text as the editor writes it.
    let doc = null;
    let timer = null;
    let inFlight = null;
    let changedWhileSaving = false;
    let chipsTimer = null;
    let editor = null;
    let building = null;

    const features = () => appCtx.features;
    const trimmed = (text) => String(text || '').replace(/\n+$/, '');
    const markdown = () => editor?.markdown() || '';
    const dirty = () => Boolean(doc) && trimmed(markdown()) !== trimmed(doc.baseline);

    function status(text, warn = false) {
      const el = $('nb-save-state');
      if (!el) return;
      el.textContent = text;
      el.classList.toggle('is-warn', warn);
    }

    async function read(kind, id) {
      if (kind === 'journal') {
        const res = await polykit.notebook.readJournal(id ? { date: id } : {});
        if (!res.success) throw new Error(res.message);
        return { kind, id: res.journal.date, markdown: res.journal.markdown, revision: res.journal.revision, today: res.today, dates: res.dates };
      }
      const res = await polykit.notebook.readPage({ id });
      if (!res.success) throw new Error(res.message);
      return { kind, ...res.page };
    }

    function edited() {
      if (!doc) return;
      status('Editing…');
      schedule();
      features().notebookFocus.typed();
      clearTimeout(chipsTimer);
      chipsTimer = setTimeout(() => features().notebookPanels.chips(markdown()), 250);
    }

    function caretMoved() {
      if (doc?.pendingLine && editor.activeLine() !== doc.pendingLine) schedule(200);
    }

    /** Loads the editor bundle and builds the one editor, on first use. */
    function ensureEditor() {
      if (!building) {
        building = features().notebookVendor.load('editor').then(() => {
          editor = features().notebookEditor.create($('nb-editor'), {
            extensions: features().notebookPage.extensions(),
            onChange: edited,
            onCaret: caretMoved,
            onBlur: () => save({ final: true }),
          });
          features().notebookToolbar.bind(editor.editor);
          features().notebookOutline.bind(editor.editor);
          return editor;
        }).catch((err) => {
          building = null;
          throw err;
        });
      }
      return building;
    }

    function schedule(delay = SAVE_DELAY) {
      clearTimeout(timer);
      timer = setTimeout(() => save(), delay);
    }

    function showConflict(show) {
      $('nb-conflict')?.classList.toggle('hidden', !show);
    }

    /** The file changed elsewhere: take it, merge it when it changed another place, or ask. */
    async function resolveRemote() {
      const target = doc;
      if (!target || target.conflict) return false;
      let remote;
      try {
        remote = await read(target.kind, target.id);
      } catch {
        return false;
      }
      if (doc !== target || remote.revision === target.revision) return true;
      const theirs = editor.normalize(remote.markdown);
      const merged = dirty() ? Blocks.mergeChanges(target.baseline, markdown(), theirs) : theirs;
      if (merged === null) {
        target.conflict = remote;
        showConflict(true);
        status('Not saved', true);
        return false;
      }
      target.revision = remote.revision;
      target.saved = remote.markdown;
      target.baseline = theirs;
      editor.replace(merged);
      features().notebookPanels.document(target);
      if (dirty()) schedule(200);
      return true;
    }

    function announce(sync) {
      const count = (sync?.created || 0) + (sync?.restored || 0);
      if (count && sync.deckTitle) toast(`${count} card${count === 1 ? '' : 's'} synced to deck ${sync.deckTitle}`);
    }

    async function write(target, final) {
      const sent = markdown();
      const activeLine = !final && editor.hasFocus() ? editor.activeLine() : null;
      status('Saving…');
      const payload = { markdown: sent, expectedRevision: target.revision, activeLine };
      const res = await (target.kind === 'journal'
        ? polykit.notebook.writeJournal({ ...payload, date: target.id })
        : polykit.notebook.writePage({ ...payload, id: target.id })
      ).catch((err) => ({ success: false, message: err.message }));
      if (doc !== target) return res.success;
      if (!res.success) {
        if (res.code === 'REVISION_CONFLICT') return (await resolveRemote()) ? 'retry' : false;
        status('Not saved', true);
        toast(res.message || 'This note could not be saved');
        return false;
      }
      target.revision = res.revision;
      target.saved = res.markdown;
      const current = markdown();
      editor.addAnchors(current, Blocks.adoptIds(current, sent, res.markdown));
      target.baseline = current === sent ? markdown() : res.markdown;
      const waiting = activeLine && Blocks.parse(res.markdown).blocks.some((b) => b.line === activeLine && !b.id);
      target.pendingLine = waiting ? activeLine : null;
      const problem = res.sync?.error ? 'flashcards not updated' : res.historyError ? 'earlier version not kept' : '';
      status(problem ? `Saved · ${problem}` : 'Saved', Boolean(problem));
      announce(res.sync);
      features().notebookRecall.refresh();
      if (res.saved) features().notebookPanels.document(target);
      if (dirty()) schedule();
      return true;
    }

    /** Writes pending changes. `final` also turns the line under the caret into a card. */
    async function save({ final = false } = {}) {
      clearTimeout(timer);
      while (inFlight) await inFlight;
      if (!doc) return true;
      if (doc.conflict) return !dirty();
      if (!dirty() && !(final && doc.pendingLine)) return true;
      inFlight = write(doc, final);
      let result;
      try {
        result = await inFlight;
      } finally {
        inFlight = null;
      }
      if (changedWhileSaving) {
        changedWhileSaving = false;
        await resolveRemote();
      }
      return result === 'retry' ? save({ final }) : result;
    }

    /** Makes the file read exactly as the editor writes it, so its line numbers can be used. */
    async function flush() {
      if (!(await save({ final: true })) || !doc || doc.conflict) return false;
      if (trimmed(markdown()) === trimmed(doc.saved)) return true;
      doc.baseline = doc.saved;
      return Boolean(await save({ final: true })) && !doc?.conflict;
    }

    /** Puts `text` in the place of the whole note as one edit, and saves it. */
    async function rewrite(text) {
      editor.replace(text, { undoable: true });
      return save({ final: true });
    }

    async function undo() {
      if (!doc) return false;
      editor.editor.commands.undo();
      return save({ final: true });
    }

    /** False when the user chose to stay with unsaved changes. */
    async function leave() {
      if (!doc) return true;
      const embeds = await features().notebookEmbed.flush();
      const saved = await save({ final: true });
      if (embeds && saved && !doc?.conflict) return true;
      if (embeds && !dirty()) return true;
      const discard = await pkRoot.PolyKitSheet.confirm({
        title: 'Discard unsaved changes?',
        text: `Your latest changes to “${doc.title}”${embeds ? '' : ' or a page embedded in it'} are not saved.`,
        cancelLabel: 'Keep editing',
        confirmLabel: 'Discard changes',
        danger: true,
      });
      if (discard) doc = null;
      return discard;
    }

    function dayLabel(date) {
      return new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
    }

    function renderHeader() {
      const title = $('nb-title');
      const crumbs = $('nb-crumbs');
      if (!doc || !title) return;
      const journal = doc.kind === 'journal';
      if (document.activeElement !== title) title.value = journal ? dayLabel(doc.id) : doc.title;
      title.readOnly = journal;
      const path = [];
      const tree = features().notebookTree;
      for (let node = tree.node(doc.parentId); node; node = tree.node(node.parentId)) path.unshift(node.title);
      if (!crumbs) return;
      if (!journal && path.length) return renderCrumbs(crumbs, path);
      crumbs.removeAttribute('title');
      crumbs.textContent = journal ? (doc.id === doc.today ? "Today's Journal" : 'Journal') : 'Unfiled';
    }

    /** One line: each name shortens on its own, and a deep path keeps its first and last two notebooks. */
    function renderCrumbs(crumbs, path) {
      const shown = path.length > 3 ? [path[0], '…', ...path.slice(-2)] : path;
      const piece = (text, className) => Object.assign(document.createElement('span'), { className, textContent: text });
      crumbs.title = path.join(' / ');
      crumbs.replaceChildren(...shown.flatMap((name, i) => [
        ...(i ? [piece(' / ', 'pk-nb-crumb-sep')] : []),
        piece(name, name === '…' ? 'pk-nb-crumb-sep' : 'pk-nb-crumb'),
      ]));
    }

    /** After a rename or move. */
    async function refreshHeader() {
      if (!doc || doc.kind !== 'page') return;
      const target = doc;
      const fresh = await read('page', target.id).catch(() => null);
      if (!fresh || doc !== target) return;
      Object.assign(target, { title: fresh.title, parentId: fresh.parentId });
      renderHeader();
      features().notebookPanels.document(target);
    }

    // What was asked for last wins: a note still loading must not cover the one, or the notebook, chosen after it.
    let asked = 0;
    let loading = 0; // notes asked for that are not on screen yet

    async function open(target) {
      asked += 1;
      loading += 1;
      try {
        return await load(target, asked);
      } finally {
        loading -= 1;
      }
    }

    async function load({ kind, id, blockId = null }, mine) {
      if (doc && doc.kind === kind && (doc.id === id || (kind === 'journal' && !id && doc.id === doc.today))) {
        show(true);
        if (blockId) editor.reveal(blockId);
        return true;
      }
      if (!(await leave())) return false;
      let loaded;
      try {
        await ensureEditor();
        loaded = await read(kind, id);
      } catch (err) {
        if (mine === asked) toast(err.message);
        return false;
      }
      if (mine !== asked) return false;
      features().notebookEmbed.reset();
      editor.load(loaded.markdown);
      doc = { ...loaded, saved: loaded.markdown, baseline: markdown(), title: kind === 'journal' ? loaded.id : loaded.title, pendingLine: null, conflict: null };
      if ($('nb-main')) $('nb-main').scrollTop = 0;
      showConflict(false);
      status('');
      show(true);
      renderHeader();
      features().notebookPanels.document(doc);
      features().notebookRecall.refresh();
      features().notebookFold.restore(doc.id);
      noteShown();
      if (blockId) editor.reveal(blockId);
      return true;
    }

    /** The materials strip and the ribbon's page actions follow the note on screen. */
    function noteShown(note = doc) {
      features().notebookMaterials.show(note);
      features().notebookRibbon.document(note);
      features().notebookOutline.render();
      if (note) features().notebookFind.refresh(0);
      else features().notebookFind.close({ focus: false });
      features().notebookShelf.opened(note);
    }

    /** Shows the editor, or nothing (a notebook is selected instead). */
    function show(visible) {
      $('nb-doc')?.classList.toggle('hidden', !visible);
      if (visible) $('nb-folder')?.classList.add('hidden');
      features().notebookRibbon.document(visible ? doc : null);
    }

    async function close() {
      asked += 1;
      if (!(await leave())) return false;
      doc = null;
      show(false);
      noteShown(null);
      features().notebookPanels.clear();
      return true;
    }

    /** Opens today's journal when nothing else is on screen or on its way there. */
    async function ensureOpen() {
      if (doc) {
        renderHeader();
        return;
      }
      if (loading || ($('nb-folder') && !$('nb-folder').classList.contains('hidden'))) return;
      if (await open({ kind: 'journal', id: null })) features().notebookTree.select('journal');
    }

    function onChanged(change) {
      if (!doc) return;
      features().notebookEmbed.onChanged(change);
      if (change.kind === 'materials') {
        if (change.id === doc.id) features().notebookMaterials.refresh();
        return;
      }
      if (change.kind === 'tree') {
        if (change.id === doc.id) refreshHeader();
        return;
      }
      if (change.id !== doc.id) return;
      if (inFlight) changedWhileSaving = true;
      else resolveRemote();
    }

    pkRoot.addEventListener?.('blur', () => save({ final: true }));
    pkRoot.addEventListener?.('beforeunload', () => { save({ final: true }); });

    $('nb-title')?.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      editor?.focus();
    });
    $('nb-title')?.addEventListener('change', async (e) => {
      const target = doc;
      const title = e.target.value.trim();
      if (!target || target.kind !== 'page' || !title || title === target.title) {
        renderHeader();
        return;
      }
      const res = await polykit.notebook.renameNode({ id: target.id, title });
      if (!res.success) toast(res.message);
      await features().notebookTree.refresh();
      await refreshHeader();
    });

    $('nb-conflict-reload')?.addEventListener('click', () => {
      if (!doc?.conflict) return;
      const remote = doc.conflict;
      editor.load(remote.markdown);
      Object.assign(doc, { conflict: null, revision: remote.revision, saved: remote.markdown, baseline: markdown(), pendingLine: null });
      showConflict(false);
      status('Reloaded');
      features().notebookPanels.document(doc);
    });
    $('nb-conflict-keep')?.addEventListener('click', () => {
      if (!doc?.conflict) return;
      Object.assign(doc, { revision: doc.conflict.revision, saved: doc.conflict.markdown, baseline: editor.normalize(doc.conflict.markdown), conflict: null });
      showConflict(false);
      save({ final: true });
    });

    return {
      open,
      close,
      leave,
      save,
      flush,
      rewrite,
      undo,
      ensureOpen,
      onChanged,
      refreshHeader,
      focusTitle: () => {
        $('nb-title')?.focus();
        $('nb-title')?.select();
      },
      current: () => doc,
      markdown,
      ready: ensureEditor,
      editor: () => editor,
      /** The editor additions this app brings: typing menus and rendering. */
      extensions: () => [features().notebookSuggest.extension(), features().notebookMath.extension(), features().notebookRecall.extension(), features().notebookFold.extension(), features().notebookFind.extension(), features().notebookBubble.extension(), features().notebookTable.extension(), features().notebookEmbed.extension(), features().notebookBlockMenu.extension(), features().notebookCitation.extension(), features().notebookHover.extension()],
    };
  });
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { name: 'notebookPage', factory };
  }
})(typeof window !== 'undefined' ? window : globalThis);

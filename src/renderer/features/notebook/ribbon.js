// PolyKit renderer feature: the Study Hub ribbon. Tabs on top, a strip of labelled command groups
// below; as the window narrows, groups fold into buttons that open the same live controls.
// Practice's controls are the buttons from before, moved here with their ids and handlers.
(function attachPolyKitFeatureNotebookRibbon(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../core/features.js');

  // `#study-single-deck-actions` (priority, Edit, AI) is shown and hidden by the Study Hub itself.
  const MOVED = Object.freeze({
    study: ['btn-study-add-card'],
    deck: ['study-single-deck-actions'],
    transfer: ['btn-study-import', 'btn-study-export'],
    session: ['btn-study-exam-history', 'btn-study-open-settings', 'btn-study-fullscreen'],
  });
  const DECK_MENU_IDS = ['btn-study-remind-task', 'btn-study-delete-deck'];

  /** A command with a ▾ of related ones. `main` is the primary button's markup. */
  const splitButton = (main, arrowId, arrowLabel, items) => `<div class="pk-ribbon-menu pk-split">${main}
      <button type="button" class="pk-split-arrow" id="${arrowId}" aria-haspopup="true" aria-expanded="false" aria-label="${arrowLabel}" title="${arrowLabel}">▾</button>
      <div class="pk-ribbon-pop"><div class="pk-ribbon-pop-group">${items.map(([attrs, label]) => `<button type="button" class="btn btn-sm" ${attrs}>${label}</button>`).join('')}</div></div>
    </div>`;

  /** The prompt that hands one page, and only that page, to an AI assistant. */
  function buildNotePrompt({ id, title, notebook, materials = [] }) {
    return [
      'Help me with one page in my PolyKit notes (PolyNotebooks).',
      '',
      `- page_id: ${id}`,
      `- Page title: ${title}`,
      `- Notebook: ${notebook || 'Unfiled'}`,
      `- Linked materials: ${materials.length ? '' : 'none'}`,
      ...materials.map((m) => `  - ${m.name}${m.kind === 'remote' ? ` (course file${m.courseId ? `, course_id ${m.courseId}` : ''})` : ' (attached file)'}`),
      '',
      'Read it with `polykit_notes_read` using that page_id. If I ask for changes, save them with `polykit_notes_write`',
      '(action "update_page" or "append"), passing the `expected_revision` you just read. Work on this page only.',
      'First tell me briefly what the page covers, then ask what I want to do with it.',
    ].join('\n');
  }

  const factory = pkRegistry.define('notebookRibbon', function createNotebookRibbonFeature(appCtx) {
    const { $ } = appCtx;
    let frame = 0;

    const ribbon = () => $('study-ribbon');
    const big = (...args) => pkRoot.PolyKitRibbon.big(...args);
    const strip = (name) => ribbon()?.querySelector(`[data-ribbon="${name}"]`);

    /* ------------------------------------------------------------ fitting the width */

    function fits(row) {
      const style = pkRoot.getComputedStyle(row);
      const shown = [...row.children].filter((c) => !c.classList.contains('hidden'));
      const used = shown.reduce((n, c) => n + c.offsetWidth, 0) + (parseFloat(style.columnGap) || 0) * Math.max(0, shown.length - 1);
      return used <= row.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    }

    /** Folds groups, lowest `data-collapse` first, until the strip fits on its one row. */
    function layout() {
      const row = ribbon()?.querySelector('.pk-ribbon-strip:not(.hidden)');
      if (!row || !row.clientWidth) return;
      const open = row.querySelector('.pk-group.is-open');
      const groups = [...row.querySelectorAll(':scope > .pk-group')];
      row.classList.remove('is-scrolling');
      groups.forEach((g) => g.classList.remove('is-collapsed'));
      const order = groups.filter((g) => g.dataset.collapse).sort((a, b) => a.dataset.collapse - b.dataset.collapse);
      for (const g of order) {
        if (fits(row)) break;
        g.classList.add('is-collapsed');
      }
      // Too narrow even folded (small window, high zoom): the strip scrolls sideways.
      row.classList.toggle('is-scrolling', !fits(row));
      if (open && !open.classList.contains('is-collapsed')) setOpen(open, false);
    }

    const relayout = () => {
      pkRoot.cancelAnimationFrame?.(frame);
      frame = pkRoot.requestAnimationFrame?.(layout) || 0;
    };

    /* ------------------------------------------------------------ popovers */

    function setOpen(host, open) {
      host.classList.toggle('is-open', open);
      host.querySelector(':scope > [aria-haspopup]')?.setAttribute('aria-expanded', String(open));
      if (!open) return;
      const pop = host.querySelector(':scope > .pk-group-body, :scope > .pk-ribbon-pop');
      // A button with its own menu elsewhere (Export in the Study Hub) has no popover here.
      if (!pop) return;
      pop.classList.remove('align-end');
      pop.style.left = '';
      pop.style.top = '';
      // A scrolling strip clips what is inside it, so its popovers are placed on the window.
      if (host.parentElement.classList.contains('is-scrolling')) {
        const anchor = host.getBoundingClientRect();
        const left = Math.max(8, Math.min(anchor.left, pkRoot.innerWidth - pop.offsetWidth - 8));
        const top = anchor.bottom + 4;
        pop.style.left = `${left}px`;
        pop.style.top = `${top}px`;
        // An ancestor can be what "fixed" measures from, so correct by where it landed.
        const landed = pop.getBoundingClientRect();
        pop.style.left = `${2 * left - landed.left}px`;
        pop.style.top = `${2 * top - landed.top}px`;
        return;
      }
      pop.classList.toggle('align-end', pop.getBoundingClientRect().right > pkRoot.innerWidth - 8);
    }

    const closeAll = (except = null) => {
      ribbon()?.querySelectorAll('.is-open').forEach((host) => {
        if (!except || !host.contains(except)) setOpen(host, false);
      });
    };

    function wirePopovers() {
      // Capture: a chosen item closes its popover, and its own handler still runs.
      document.addEventListener('click', (e) => {
        if (!ribbon()?.contains(e.target)) {
          closeAll();
          return;
        }
        const trigger = e.target.closest('[aria-haspopup]');
        if (trigger) {
          const host = trigger.parentElement;
          const open = !host.classList.contains('is-open');
          closeAll(host);
          setOpen(host, open);
        } else if (e.target.closest('button')) {
          closeAll();
        }
      }, true);
      // A popover placed on the window must not stay behind when its button scrolls away.
      ribbon().addEventListener('scroll', (e) => {
        if (e.target.classList?.contains('pk-ribbon-strip')) closeAll();
      }, true);
      ribbon().addEventListener('wheel', (e) => {
        const row = e.target.closest('.pk-ribbon-strip.is-scrolling');
        if (!row || e.target.closest('.is-open') || !e.deltaY) return;
        e.preventDefault();
        row.scrollLeft += e.deltaY;
      }, { passive: false });
      ribbon().addEventListener('keydown', (e) => {
        const host = e.target.closest('.is-open');
        if (e.key !== 'Escape' || !host) return;
        e.stopPropagation();
        setOpen(host, false);
        host.querySelector(':scope > [aria-haspopup]')?.focus();
      });
    }

    /* ------------------------------------------------------------ Practice */

    function modeControl() {
      const wrap = document.createElement('div');
      wrap.className = 'pk-rb-rows';
      wrap.innerHTML = `<select class="pk-select pk-mode" id="study-mode-select" aria-label="Study mode">
        <option value="bank" hidden>Question Bank</option>
        <option value="practice">Practice</option>
        <option value="exam">Exam Mode</option>
      </select>`;
      return wrap;
    }

    function deckMenu() {
      const anchor = document.createElement('div');
      anchor.className = 'pk-ribbon-menu';
      anchor.innerHTML = `<button type="button" class="pk-big" id="btn-study-deck-menu" aria-haspopup="true" aria-expanded="false" aria-controls="study-deck-menu"><span class="pk-ico" aria-hidden="true">${pkRoot.PolyKitRibbon.glyph('more')}</span><span>More ▾</span></button>
        <div class="pk-ribbon-pop" id="study-deck-menu">
          <div class="pk-ribbon-pop-group" id="study-deck-menu-one"></div>
        </div>`;
      return anchor;
    }

    /** The old mode buttons stay as the one source of truth; these controls only press and mirror them. */
    function mirrorMode() {
      const active = ['practice', 'exam', 'bank'].find((m) => $(`btn-study-mode-${m}`)?.classList.contains('active')) || 'practice';
      if ($('study-mode-select')) $('study-mode-select').value = active;
      $('btn-study-bank-toggle')?.setAttribute('aria-pressed', String(active === 'bank'));
    }

    function buildPractice() {
      const row = strip('practice');
      const single = $('study-single-deck-actions');
      if (!row || !single) return;
      const { group } = pkRoot.PolyKitRibbon;
      const wrappers = [$('btn-study-import')?.closest('.ix-142'), single.parentElement, $('study-mode-segmented')];
      row.innerHTML = [
        group({ id: 'view', label: 'View', icon: 'panel', body: big('study-sidebar-toggle', 'panel', 'Sidebar', ' aria-label="Show or hide the decks sidebar" aria-pressed="true"') }),
        group({ id: 'deck', label: 'Deck', icon: 'card', collapse: 3, body: '' }),
        group({ id: 'study', label: 'Study', icon: 'play', collapse: 4, body: '' }),
        group({ id: 'transfer', label: 'Transfer', icon: 'transfer', collapse: 1, body: '' }),
        group({ id: 'session', label: 'Session', icon: 'settings', collapse: 2, body: '' }),
      ].join('');
      const body = (id) => row.querySelector(`[data-group="${id}"] > .pk-group-body`);

      body('study').append(modeControl());
      for (const [name, ids] of Object.entries(MOVED)) {
        for (const id of ids) if ($(id)) body(name).append($(id));
      }
      for (const id of [...MOVED.study, ...MOVED.transfer, ...MOVED.session]) $(id)?.classList.add('pk-big');

      const menu = deckMenu();
      body('deck').append(menu);
      const one = menu.querySelector('#study-deck-menu-one');
      for (const id of DECK_MENU_IDS) if ($(id)) one.append($(id));
      for (const wrapper of wrappers) wrapper?.classList.add('hidden');

      // The same split button as PolyNotebooks: Copy ID, with the AI prompts under ▾.
      menu.insertAdjacentHTML('beforebegin', splitButton(big('btn-study-copy-id', 'copy', 'Copy ID', ' data-deck-copy="id" title="Copy this deck ID for an AI assistant"'), 'btn-study-ai-more', 'AI prompts for this deck', [
        ['data-deck-copy="notes"', 'Prompt: flashcards from my notes'],
        ['data-deck-copy="mcq"', 'Prompt: exam-style MCQs'],
      ]));
      const split = body('deck').querySelector('.pk-split');
      if ($('btn-study-ai-prompt')) split.querySelector('.pk-ribbon-pop-group').prepend($('btn-study-ai-prompt'));

      body('study').insertAdjacentHTML('beforeend', big('btn-study-bank-toggle', 'question', 'Question Bank', ' aria-pressed="false"'));
      body('study').insertAdjacentHTML('beforeend', '<div class="pk-ribbon-surface-host" data-surface-host="study.ribbon.study" data-surface-style="ribbon-big"></div>');
      $('btn-study-bank-toggle').addEventListener('click', () => {
        $($('btn-study-mode-bank')?.classList.contains('active') ? 'btn-study-mode-practice' : 'btn-study-mode-bank')?.click();
      });
      $('study-mode-select').addEventListener('change', (e) => {
        const chosen = e.target.value;
        // A running exam may refuse; the dropdown follows what actually happens.
        mirrorMode();
        $(`btn-study-mode-${chosen}`)?.click();
      });
      new MutationObserver(mirrorMode).observe($('study-mode-segmented'), { subtree: true, attributes: true, attributeFilter: ['class'] });
      mirrorMode();

      // The deck's own actions follow the bar's deck controls.
      const stage = $('study-workspace');
      const follow = () => {
        // The deck's actions stay in place and are only usable with one deck open.
        const none = single.classList.contains('hidden') || Boolean(stage?.classList.contains('hidden'));
        one.classList.toggle('hidden', none);
        const controls = [...single.querySelectorAll('button, select'), ...menu.parentElement.querySelectorAll('.pk-split button'), $('btn-study-deck-menu'), $('btn-study-export')];
        for (const control of controls) if (control) control.disabled = none;
        relayout();
      };
      for (const watched of [single, stage]) if (watched) new MutationObserver(follow).observe(watched, { attributes: true, attributeFilter: ['class'] });
      const history = $('btn-study-exam-history');
      if (history) new MutationObserver(relayout).observe(history, { attributes: true, attributeFilter: ['class'] });
      follow();
    }

    /* ------------------------------------------------------------ PolyNotebooks */

    /** Page, Transfer and Study, after the formatting groups. */
    /** Copies the AI prompt for a page: the open one (ribbon, AI Integration) or one picked in the sidebar. */
    async function copyPagePrompt(pageId) {
      const features = appCtx.features;
      const open = features.notebookPage.current();
      const doc = typeof pageId === 'string' && open?.id !== pageId ? features.notebookTree.node(pageId) : open;
      if (doc?.kind !== 'page') return;
      if (doc === open) await features.notebookPage.save({ final: true });
      const res = await appCtx.polykit.notebook.materials({ target: { pageId: doc.id } });
      const path = [];
      const tree = features.notebookTree;
      for (let node = tree.node(doc.parentId); node; node = tree.node(node.parentId)) path.unshift(node.title);
      appCtx.api.copyText(buildNotePrompt({ id: doc.id, title: doc.title, notebook: path.join(' / '), materials: res.materials || [] }), 'AI prompt for this page copied.');
    }

    function buildNotes() {
      const row = strip('notes');
      if (!row) return;
      const { group } = pkRoot.PolyKitRibbon;
      // Page comes first, beside View; the formatting groups sit between it and Transfer.
      row.querySelector(':scope > [data-group="view"]').insertAdjacentHTML('afterend', group({
        id: 'page', label: 'Page', icon: 'page', collapse: 6,
        body: big('nb-save-now', 'save', 'Save', ' disabled')
          + splitButton(big('nb-copy-id', 'copy', 'Copy ID', ' disabled'), 'nb-copy-more', 'More copy options', [['id="nb-copy-prompt"', 'Copy AI Prompt']])
          + big('nb-attach', 'attach', 'Attach', ' disabled'),
      }));
      row.insertAdjacentHTML('beforeend', [
        group({
          id: 'transfer', label: 'Transfer', icon: 'transfer', collapse: 1,
          body: big('nb-import', 'download', 'Import', ' title="Import a .polynote bundle"')
            + `<div class="pk-ribbon-menu">${big('nb-export', 'upload', 'Export ▾', ' disabled aria-haspopup="true" aria-expanded="false" aria-controls="nb-export-menu"')}
              <div class="pk-ribbon-pop" id="nb-export-menu"><div class="pk-ribbon-pop-group">
                <button type="button" class="btn btn-sm" id="nb-export-pdf">PDF document</button>
                <button type="button" class="btn btn-sm" id="nb-export-bundle">This page (.polynote)</button>
                <button type="button" class="btn btn-sm" id="nb-export-notebook">Whole notebook (.polynote)</button>
              </div></div></div>`,
        }),
        group({ id: 'study', label: 'Study', icon: 'play', collapse: 3, body: big('nb-focus', 'focus', 'Focus', ' aria-pressed="false" disabled') + big('nb-practice', 'play', 'Practice Deck', ' disabled') }),
      ].join(''));

      const features = () => appCtx.features;
      $('nb-save-now').addEventListener('click', async () => {
        if (await features().notebookPage.save({ final: true })) appCtx.toast('Saved');
      });
      $('nb-copy-id').addEventListener('click', () => {
        const doc = features().notebookPage.current();
        if (doc?.kind === 'page') appCtx.api.copyText(doc.id, 'Page ID copied. Paste it into your AI prompt.');
        else if (folderId) appCtx.api.copyText(folderId, 'Notebook ID copied. Paste it into your AI prompt.');
      });
      $('nb-copy-prompt').addEventListener('click', copyPagePrompt);
      $('nb-attach').addEventListener('click', () => features().notebookMaterials.attach());
      $('nb-export-pdf').addEventListener('click', () => exportPdf());
      $('nb-export-bundle').addEventListener('click', () => exportBundle(features().notebookPage.current()?.id));
      $('nb-export-notebook').addEventListener('click', () => exportBundle(notebookId()));
      $('nb-import').addEventListener('click', (e) => {
        const surfaces = pkRoot.PolyKitAddonSurfaces;
        if (!surfaces) return importBundle();
        return surfaces.importButton(e.currentTarget, 'note', { label: '.polynote bundle…', run: importBundle }, () => features().notebookTree.refresh(), { notebookId: notebookId() });
      });
      $('nb-focus').addEventListener('click', () => features().notebookFocus.toggle());
      $('nb-practice').addEventListener('click', async () => {
        const doc = features().notebookPage.current();
        if (!doc) return;
        await features().notebookPage.save({ final: true });
        const res = await appCtx.polykit.notebook.deckFor({ pageId: doc.id });
        if (res.deckId) features().studyHub.openStudyScope({ scope: 'deck', deckId: res.deckId });
        else appCtx.toast('No cards here yet. Add a flashcard to this notebook first.');
      });
    }

    // The notebook on screen: the open folder, or the one holding the open page.
    let folderId = null;
    const notebookId = () => folderId || appCtx.features.notebookPage.current()?.parentId || null;

    function report(res, done) {
      if (res.canceled) return;
      appCtx.toast(res.success ? done(res) : res.message);
    }

    const exported = (res) => `Saved ${res.filename}.${res.linkedOnly?.length ? ` Kept as Moodle links only: ${res.linkedOnly.join(', ')}.` : ''}`;

    /** The note's addon questions and addon blocks as their addons draw them on paper. */
    async function addonPrints(target) {
      const hooks = pkRoot.PolyKitAddonQuestionTypes;
      const editorHooks = pkRoot.PolyKitAddonEditor;
      if (!hooks && !editorHooks?.hasBlocks()) return { prints: {}, blocks: [] };
      const res = await appCtx.polykit.notebook.printCards?.({ target });
      const prints = {};
      for (const card of res?.cards || []) {
        const out = hooks?.print(card);
        if (out) prints[card.id] = out;
      }
      const blocks = [];
      for (const { lang, source } of res?.blocks || []) {
        const out = editorHooks?.print(lang, source);
        if (out) blocks.push({ lang, source, blocks: out });
      }
      return { prints, blocks };
    }

    /** `pageId` names a page from the sidebar; without it the note on screen is exported. */
    async function exportPdf(pageId = null) {
      const doc = appCtx.features.notebookPage.current();
      if (!pageId && !doc) return null;
      await appCtx.features.notebookPage.save({ final: true });
      const target = pageId ? { pageId } : doc.kind === 'page' ? { pageId: doc.id } : { date: doc.id };
      const res = await appCtx.polykit.notebook.exportPdf({ target, ...(await addonPrints(target)) });
      report(res, exported);
      return res;
    }

    async function exportBundle(id) {
      if (!id) return;
      await appCtx.features.notebookPage.save({ final: true });
      appCtx.toast('Preparing the bundle…');
      const res = await appCtx.polykit.notebook.exportBundle({ id });
      report(res, exported);
      return res;
    }

    async function importBundle() {
      const res = await appCtx.polykit.notebook.importBundle({ parentId: notebookId() });
      report(res, (done) => `Imported ${done.pages} ${done.pages === 1 ? 'page' : 'pages'}${done.cards ? ` and ${done.cards} ${done.cards === 1 ? 'card' : 'cards'}` : ''}.`);
      if (!res.success || res.canceled) return;
      await appCtx.features.notebookTree.refresh();
      if (res.kind === 'page') await appCtx.features.notebook.openDoc({ kind: 'page', id: res.id });
    }

    /** What Export offers: `doc` is the open note, `folder` the notebook shown instead of one. */
    function exportState(doc, folder) {
      folderId = folder;
      const set = (id, enabled) => {
        const button = $(id);
        if (button) button.disabled = !enabled;
      };
      set('nb-export', Boolean(doc || folder));
      set('nb-export-pdf', Boolean(doc));
      set('nb-export-bundle', doc?.kind === 'page');
      set('nb-export-notebook', Boolean(folder || doc?.parentId));
      if (folder && !doc) {
        const copyBtn = $('nb-copy-id');
        if (copyBtn) {
          copyBtn.disabled = false;
          copyBtn.title = 'Copy this notebook ID for an AI assistant';
        }
      }
    }

    function setPracticeCount(count) {
      const btn = $('nb-practice');
      const label = btn?.querySelector('span:last-child');
      if (label) label.textContent = count > 0 ? `Practice (${count})` : 'Practice Deck';
    }

    /** Which page actions apply to the open note (`null` when none is shown). */
    function document_(doc) {
      exportState(doc, null);
      const set = (id, enabled, why = '') => {
        const button = $(id);
        if (!button) return;
        button.disabled = !enabled;
        if (why) button.title = why;
      };
      set('nb-save-now', Boolean(doc), 'Save now');
      set('nb-copy-id', doc?.kind === 'page', 'Copy this page ID for an AI assistant');
      set('nb-copy-more', doc?.kind === 'page');
      set('nb-attach', Boolean(doc), 'Link course materials or files');
      set('nb-focus', Boolean(doc), appCtx.features?.notebookFocus?.armed?.()
        ? 'Auto-Focus is ON — sidebars slide away as soon as you type (click to turn off)'
        : 'Auto-Focus Mode — turn on to slide sidebars away as soon as you type');
      const focusBtn = $('nb-focus');
      if (focusBtn) {
        const isArmed = Boolean(appCtx.features?.notebookFocus?.armed?.());
        focusBtn.setAttribute?.('data-tip-title', isArmed ? 'Auto-Focus Mode (On)' : 'Auto-Focus Mode (Off)');
        focusBtn.setAttribute?.('data-tip-desc', isArmed
          ? 'Sidebars slide away automatically as soon as you type and page headers fade out. Your saved sidebar widths are never changed.'
          : 'Click to arm Auto-Focus. As soon as you start typing, both the app sidebar and notebooks sidebar slide away and page headers fade out for distraction-free writing.');
        focusBtn.setAttribute?.('data-tip-meta', isArmed
          ? 'Click to turn off · Press Esc or touch the left edge to bring sidebars back'
          : 'Exit anytime: press Esc or move your mouse to the left edge');
        focusBtn.removeAttribute?.('data-tip-delay');
      }
      set('nb-practice', Boolean(doc), 'Study the cards of this notebook');
      if (!doc) setPracticeCount(0);
    }

    function show(section) {
      closeAll();
      ribbon()?.querySelectorAll('[data-ribbon]').forEach((row) => row.classList.toggle('hidden', row.dataset.ribbon !== section));
      $('nb-quick')?.classList.toggle('hidden', section !== 'notes');
      layout();
      relayout();
    }

    function wire() {
      if (!ribbon()) return;
      buildPractice();
      wirePopovers();
      if (pkRoot.ResizeObserver) new pkRoot.ResizeObserver(relayout).observe(ribbon());
      document.fonts?.ready.then(relayout);
      $('ribbon-new-note')?.addEventListener('click', () => appCtx.features.notebookTree.createPage(null));
      $('ribbon-journal')?.addEventListener('click', () => appCtx.features.notebook.openDoc({ kind: 'journal', id: null }));
      const practise = (id) => () => {
        appCtx.features.notebook.show('practice');
        $(id)?.click();
      };
      $('ribbon-daily-review')?.addEventListener('click', practise('btn-study-daily-review'));
      $('ribbon-exam')?.addEventListener('click', practise('btn-study-mode-exam'));
      // Their sheets open over whichever section is showing.
      $('ribbon-new-deck')?.addEventListener('click', () => $('btn-study-new-deck')?.click());
      // Bind Study Hub ribbon surface hosts (LMS addons put "Pull Quiz" / "Pull Quizzes" here).
      ribbon().querySelectorAll('[data-surface-host="study.ribbon.study"]').forEach((host) => {
        pkRoot.PolyKitSurfaceActions?.bindHost?.(host, 'study.ribbon.study', () => ({
          style: 'ribbon-big',
          data: { state: appCtx.state },
        }));
      });
      pkRoot.PolyKitAddonSlots?.onChange?.((what) => {
        if (what === 'surfaceActions' || what === 'rollback') relayout();
      });
    }

    return { exportPdf, exportBundle, wire, copyPagePrompt, buildNotes, show, layout: relayout, setPracticeCount, document: document_, folder: (id) => exportState(null, id) };
  });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { name: 'notebookRibbon', factory, MOVED, DECK_MENU_IDS, buildNotePrompt };
  }
})(typeof window !== 'undefined' ? window : globalThis);

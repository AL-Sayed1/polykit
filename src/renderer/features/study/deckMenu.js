// PolyKit renderer feature: the ⋯ menu of a deck in the Decks sidebar (also on right-click).
(function attachPolyKitFeatureStudyDeckMenu(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../core/features.js');

  const factory = pkRegistry.define('studyDeckMenu', function createStudyDeckMenuFeature(appCtx) {
    const { polykit, $, toast, state } = appCtx;

    const deckOf = (id) => (state.studyDecks || []).find((d) => String(d.id) === id) || null;

    /** Addon question types are drawn by their addon, here, since the print window runs no addon code. */
    async function addonPrints(id) {
      const hooks = pkRoot.PolyKitAddonQuestionTypes;
      if (!hooks) return {};
      const res = await polykit.study.getDeck(id).catch(() => null);
      const prints = {};
      for (const card of res?.deck?.cards || []) {
        const out = hooks.print(card);
        if (out) prints[card.id] = out;
      }
      return prints;
    }

    async function exportDeck(id, kind = 'json') {
      const res = await (kind === 'pdf' ? polykit.study.exportDeckPdf(id, await addonPrints(id)) : polykit.study.exportDeck(id));
      if (res?.success) {
        const name = String(res.filePath || '').split(/[\\/]/).pop() || 'deck';
        toast(`Exported ${name}`);
      }
      else if (res?.message && !res.canceled) toast(res.message);
      return res;
    }

    /** Each deck has its own save dialog; cancelling one stops the rest. */
    async function exportDecks(ids, kind) {
      for (const id of ids) {
        const res = await exportDeck(id, kind);
        if (res?.canceled) break;
      }
    }

    const exportItems = (...ids) => [
      { label: ids.length > 1 ? 'Deck files…' : 'Deck file…', run: () => exportDecks(ids, 'json') },
      { label: ids.length > 1 ? 'PDF documents…' : 'PDF document…', run: () => exportDecks(ids, 'pdf') },
      ...(pkRoot.PolyKitAddonSurfaces?.exportItems('deck', ids) || []),
    ];
    const addonActions = (ids) => pkRoot.PolyKitAddonSurfaces?.actionItems('deck', ids) || [];

    $('btn-study-export')?.addEventListener('click', (e) => {
      const id = state.selectedDeckId;
      if (!id) return;
      pkRoot.PolyKitMenu.open({ anchor: e.currentTarget, label: 'Export deck as', items: exportItems(String(id)) });
    });

    /** Only the name changes: the open session, an exam included, is left as it is. */
    async function rename(id, title) {
      const res = await polykit.study.editDeck(id, { action: 'rename', title }).catch(() => null);
      if (!res?.success) {
        toast(res?.message || 'Failed to rename deck');
        return;
      }
      if (String(state.selectedDeck?.id) === id) {
        state.selectedDeck.title = title;
        if (state.studyScope === 'deck') $('study-deck-title').textContent = title;
      }
      await appCtx.api.refreshHubStatsOnly();
    }

    function startRename(row) {
      const id = row.dataset.rowDeck;
      const deck = deckOf(id);
      if (!deck) return;
      const input = document.createElement('input');
      input.type = 'text';
      input.className = 'input study-deck-rename';
      input.maxLength = 120;
      input.value = deck.title;
      input.setAttribute('aria-label', 'New deck name');
      row.classList.add('is-renaming');
      row.append(input);
      input.focus();
      input.select();
      let done = false;
      const finish = async (commit) => {
        if (done) return;
        done = true;
        const title = input.value.trim();
        input.remove();
        row.classList.remove('is-renaming');
        if (commit && title && title !== deck.title) await rename(id, title);
      };
      input.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Enter' && !e.isComposing) {
          e.preventDefault();
          finish(true);
        }
        if (e.key === 'Escape') finish(false);
      });
      input.addEventListener('blur', () => finish(true));
    }

    /** The menu of a selection: the same actions as the bar above the list. */
    function selectionItems() {
      const ids = [...state.selectedMultiDeckIds];
      const press = (id) => () => $(id)?.click();
      return [
        { label: `Study ${ids.length} selected`, run: press('btn-study-multi-go') },
        ...(ids.length > 1 ? [{ label: 'Merge…', run: press('btn-study-multi-merge') }] : []),
        { label: 'Export', items: exportItems(...ids) },
        ...addonActions(ids),
        { label: 'Clear selection', run: press('btn-study-multi-clear') },
        { divider: true },
        { label: 'Move to Trash', danger: true, run: press('btn-study-multi-delete') },
      ];
    }

    function items(row) {
      const id = row.dataset.rowDeck;
      return [
        { label: 'Copy ID', run: () => appCtx.api.copyText(id, 'Deck ID copied. Paste it into your AI prompt.') },
        {
          label: 'Copy AI Prompt',
          run: async () => {
            const dRes = await polykit.study.getDeck?.(id).catch(() => null);
            const deck = dRes?.success && dRes.deck ? dRes.deck : deckOf(id);
            const text = appCtx.features?.studyDecks?.buildStudyDeckAiPrompt?.(deck);
            if (text) appCtx.api.copyText(text, `Copied AI prompt for “${deck?.title || 'deck'}”`);
          },
        },
        {
          label: 'Link Exam…',
          run: () => {
            const deck = deckOf(id);
            if (deck) appCtx.api.openStudyExamLinkModal?.(deck);
          },
        },
        { label: 'Rename', run: () => startRename(row) },
        {
          label: 'Select',
          run: () => {
            state.studyCombineMode = true;
            state.selectedMultiDeckIds.add(id);
            state.studyCombineHadSelection = true;
            appCtx.features?.studyHub?.refreshHubStatsOnly?.();
          },
        },
        { label: 'Export', items: exportItems(id) },
        ...addonActions([id]),
        { divider: true },
        { label: 'Move to Trash', danger: true, run: () => appCtx.api.openStudyDeleteConfirmModal([id]) },
      ];
    }

    function open(row, point = null) {
      const anchor = row.querySelector('[data-deck-more]');
      if (!anchor) return;
      pkRoot.PolyKitMenu.open({
        anchor,
        point,
        focusBack: row.querySelector('[data-deck-id]'),
        label: `Actions for ${deckOf(row.dataset.rowDeck)?.title || 'deck'}`,
        items: items(row),
      });
    }

    const list = $('study-deck-list');
    list?.addEventListener('click', (e) => {
      const more = e.target.closest('[data-deck-more]');
      if (more) open(more.closest('[data-row-deck]'));
    });
    list?.addEventListener('contextmenu', (e) => {
      const row = e.target.closest('[data-row-deck]');
      // A text box keeps the system's menu.
      if (!row || e.target.closest('input')) return;
      e.preventDefault();
      if (state.selectedMultiDeckIds?.has(row.dataset.rowDeck)) {
        pkRoot.PolyKitMenu.open({
          anchor: row.querySelector('[data-deck-id]'),
          point: { x: e.clientX, y: e.clientY },
          label: 'Actions for the selected decks',
          items: selectionItems(),
        });
        return;
      }
      if (!row.querySelector('[data-deck-more]')) return;
      open(row, { x: e.clientX, y: e.clientY });
    });

    return { items, selectionItems, startRename, exportItems };
  });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { name: 'studyDeckMenu', factory };
  }
})(typeof window !== 'undefined' ? window : globalThis);

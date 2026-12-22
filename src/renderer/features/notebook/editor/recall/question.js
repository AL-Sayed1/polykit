// PolyKit renderer feature: an embedded question. Made with the Study Hub card sheet (`???`), kept in
// the note's deck, and answered with the same widgets as Practice.
(function attachPolyKitFeatureNotebookQuestion(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../../../core/features.js');

  const RATINGS = [[1, 'Again'], [2, 'Hard'], [3, 'Good'], [4, 'Easy']];

  const factory = pkRegistry.define('notebookQuestion', function createNotebookQuestionFeature(appCtx) {
    const { polykit, toast } = appCtx;

    /** The card takes a block of its own, with the caret on the line after it. */
    function insert(editor, id) {
      const { $from } = editor.state.selection;
      const blank = $from.depth === 1 && !$from.parent.content.size;
      const at = $from.depth ? (blank ? $from.before(1) : $from.after(1)) : $from.pos;
      editor.chain()
        .insertContentAt(blank ? { from: at, to: $from.after(1) } : at, [{ type: 'pkQuestion', attrs: { id } }, { type: 'paragraph' }])
        .setTextSelection(at + 2)
        .focus()
        .run();
    }

    async function create(editor) {
      const page = appCtx.features.notebookPage;
      const doc = page.current();
      if (!doc) return;
      await page.save();
      appCtx.features.studyCardEditor.openStudyCardModal(null, null, {
        type: 'mcq',
        submit: async (card) => {
          if (page.current() !== doc) return { success: false, message: 'That note is no longer open' };
          const res = await polykit.notebook.createQuestion({ pageId: doc.id, card }).catch((err) => ({ success: false, message: err.message }));
          if (!res.success) return res;
          insert(editor, res.blockId);
          await page.save();
          appCtx.features.notebookRecall.refresh();
          toast('Question added to this note and its deck');
          return res;
        },
      });
    }

    function ratingBar(entry) {
      const bar = document.createElement('div');
      bar.className = 'pk-solver-rate hidden';
      bar.setAttribute('aria-label', 'How well did you remember it?');
      for (const [rating, label] of RATINGS) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn btn-sm';
        button.dataset.rating = String(rating);
        button.textContent = label;
        button.addEventListener('click', async () => {
          const res = await polykit.study.reviewCard(entry.deckId, entry.card.id, rating).catch(() => null);
          if (!res?.success) {
            toast(res?.message || 'Failed to save card schedule');
            return;
          }
          toast('Review saved');
          pkRoot.PolyKitSheet.close();
        });
        bar.appendChild(button);
      }
      return bar;
    }

    /** Practice's own widget for the card; rating it is optional and schedules the card. */
    function solve(entry) {
      const Widgets = pkRoot.PolyKitStudyWidgets;
      const { card, deckId } = entry;
      const body = document.createElement('div');
      body.className = 'pk-solver';
      const stage = document.createElement('div');
      stage.className = 'pk-solver-stage';
      const rate = ratingBar(entry);
      body.append(stage, rate);
      const header = `${Widgets.renderCardPromptHtml(card)}${Widgets.renderPromptMediaTag?.(card) || ''}`;
      const reveal = () => rate.classList.remove('hidden');
      const handled = Widgets.renderPracticeType({
        stage, card, deckId, headerHtml: header, helpers: { recordSessionAccuracy: () => {}, revealPracticeCard: reveal },
      });
      if (!handled) {
        stage.innerHTML = `${header}<button type="button" class="btn btn-sm">Show Answer</button>`;
        stage.querySelector('button:last-child').addEventListener('click', (e) => {
          const answer = document.createElement('div');
          answer.className = 'pk-solver-answer';
          answer.textContent = [card.answerText, card.explanation].filter(Boolean).join('\n\n') || 'No answer saved.';
          e.currentTarget.replaceWith(answer);
          reveal();
        });
      }
      Widgets.hydrateMedia?.(stage);
      return pkRoot.PolyKitSheet.open({ title: 'Question', body, wide: true, buttons: [{ label: 'Close', value: true }] });
    }

    function fill(el, entry) {
      const Widgets = pkRoot.PolyKitStudyWidgets;
      const head = document.createElement('div');
      head.className = 'pk-embed-head';
      head.textContent = entry ? `Question · ${entry.deckTitle}` : 'Question';
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'pk-embed-remove';
      remove.textContent = '✕';
      remove.title = 'Remove question from this note';
      remove.setAttribute('aria-label', remove.title);
      const body = document.createElement('div');
      body.className = 'pk-embed-prompt';
      // Only the prompt: answers and options stay out of the note.
      if (entry) body.innerHTML = `${Widgets.renderCardPromptHtml(entry.card)}${Widgets.renderPromptMediaTag?.(entry.card) || ''}`;
      else body.textContent = 'This question is not in a deck.';
      el.replaceChildren(head, body, remove);
      if (!entry) return;
      const answer = document.createElement('button');
      answer.type = 'button';
      answer.className = 'btn btn-sm pk-embed-answer';
      answer.textContent = 'Answer';
      answer.addEventListener('click', () => solve(entry));
      el.append(answer);
      Widgets.hydrateMedia?.(el);
    }

    /** The node view: one selectable block that redraws when its card changes. */
    function view(initial, editorView, getPos, decorations) {
      let node = initial;
      let shown = null;
      const dom = document.createElement('div');
      dom.className = 'pk-embed';
      dom.contentEditable = 'false';

      function show(list) {
        const entry = list.find((d) => d.spec?.pkEntry !== undefined)?.spec.pkEntry || null;
        const next = JSON.stringify(entry ? [node.attrs.id, entry.deckTitle, entry.card.promptHtml || entry.card.prompt] : [node.attrs.id]);
        if (next === shown) return;
        shown = next;
        fill(dom, entry);
      }

      dom.addEventListener('mousedown', (e) => { if (e.target.closest('button')) e.preventDefault(); });
      dom.addEventListener('click', (e) => {
        if (!e.target.closest('.pk-embed-remove')) return;
        const pos = getPos();
        if (typeof pos !== 'number') return;
        editorView.dispatch(editorView.state.tr.delete(pos, pos + node.nodeSize).scrollIntoView());
        editorView.focus();
      });
      show(decorations);
      return {
        dom,
        update(next, list) {
          if (next.type !== node.type) return false;
          node = next;
          show(list);
          return true;
        },
        // Its buttons act on their own; anywhere else a click selects the whole card.
        stopEvent: (e) => Boolean(e.target.closest?.('button')),
        ignoreMutation: () => true,
      };
    }

    appCtx.features.notebookCommands.add({
      id: 'question',
      label: 'Question',
      icon: 'question',
      group: 'Study',
      hint: '???',
      keywords: 'mcq quiz embed exam',
      run: (editor) => create(editor),
    });

    return { create, solve, view };
  });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { name: 'notebookQuestion', factory };
  }
})(typeof window !== 'undefined' ? window : globalThis);

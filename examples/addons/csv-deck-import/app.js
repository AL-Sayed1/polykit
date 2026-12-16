// A hint field on PolyKit's own flashcards, kept in the card's ext. Grading and the card itself are PolyKit's.
PolyKitAddons.register('csv-deck-import', (api) => {
  const hintOf = (card) => card?.ext?.['csv-deck-import']?.hint || '';
  let input = null;

  api.study.extendType('flashcard', {
    render(el, card, { mode }) {
      if (!hintOf(card) || mode === 'exam') return;
      const button = el.ownerDocument.createElement('button');
      button.type = 'button';
      button.className = 'btn btn-ghost btn-sm';
      button.textContent = 'Show hint';
      button.addEventListener('click', () => { button.textContent = `Hint: ${hintOf(card)}`; });
      el.appendChild(button);
    },
    editor: {
      render(el) {
        const label = el.ownerDocument.createElement('label');
        label.textContent = 'Hint (optional)';
        input = el.ownerDocument.createElement('input');
        input.type = 'text';
        input.maxLength = 500;
        input.className = 'csv-deck-import-hint';
        label.appendChild(input);
        el.appendChild(label);
      },
      populate(card) { input.value = hintOf(card); },
      collect() { return { ext: input.value.trim() ? { hint: input.value.trim() } : null }; },
    },
    print(card) {
      return hintOf(card) ? [{ kind: 'note', text: `Hint: ${hintOf(card)}` }] : null;
    },
  });
});

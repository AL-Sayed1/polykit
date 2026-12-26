// PolyKit renderer feature: Study Hub → Import → Paste or open a list. A pasted or opened list becomes flashcards, with a
// preview before anything is saved. The main process reads the list (src/services/study/textImport.js).
(function attachPolyKitImportCards(root) {
  'use strict';

  const doc = () => root.document;
  const SEPARATOR_NAMES = { tab: 'Tab', semicolon: 'Semicolon ( ; )', comma: 'Comma ( , )', dash: 'Dash ( - )' };
  const plural = (n, one) => `${n.toLocaleString()} ${one}${n === 1 ? '' : 's'}`;

  let sheet = null;
  let ctx = null;
  let count = 0;
  let asked = 0; // only the newest preview is shown
  let splitting = false; // the person chooses the separator

  /** "128 cards, 2 lines skipped" */
  function summary(res) {
    if (!res.count) return 'No cards yet. Each line needs a front and a back.';
    if (res.tooMany) return `More than ${res.max.toLocaleString()} cards. Split the list into smaller ones.`;
    return [plural(res.count, 'card'), res.skipped ? `${plural(res.skipped, 'line')} skipped` : ''].filter(Boolean).join(', ');
  }

  function build() {
    const backdrop = doc().createElement('div');
    backdrop.className = 'sheet-backdrop hidden';
    backdrop.id = 'study-import-sheet';
    backdrop.innerHTML = `
      <div class="sheet pk-imp-sheet" role="dialog" aria-modal="true" aria-labelledby="pk-imp-title">
        <div class="pk-tt-sheet-head">
          <h2 id="pk-imp-title">Import Cards</h2>
          <button type="button" class="btn btn-ghost btn-sm" data-imp="close" aria-label="Close">✕</button>
        </div>
        <p class="pk-imp-hint">Paste a Quizlet export or two spreadsheet columns, or type one card on each line.</p>
        <textarea class="input pk-imp-text" data-imp="text" rows="7" spellcheck="false" aria-label="Your list" placeholder="mitochondria - makes energy for the cell&#10;ribosome - builds proteins"></textarea>
        <div class="pk-imp-row">
          <button type="button" class="btn btn-sm" data-imp="file">Choose File…</button>
          <span class="pk-imp-count" data-imp="count" role="status"></span>
          <button type="button" class="pk-quiet-link hidden" data-imp="wrong">Split in the wrong place?</button>
          <label class="hidden" data-imp="split">Between the sides <select class="select" data-imp="separator"><option value="auto">Automatic</option>${Object.entries(SEPARATOR_NAMES).map(([id, name]) => `<option value="${id}">${name}</option>`).join('')}</select></label>
        </div>
        <div class="pk-imp-preview hidden" data-imp="preview"></div>
        <div class="pk-imp-row hidden" data-imp="where">
          <label data-imp="deck-field">Add to <select class="select" data-imp="deck"></select></label>
          <input type="text" class="input pk-imp-name" data-imp="name" maxlength="120" placeholder="Name of the new deck" aria-label="Name of the new deck" />
        </div>
        <div class="pk-tt-error hidden" data-imp="error" role="alert"></div>
        <div class="pk-tt-sheet-foot"><span class="pk-tt-spacer"></span>
          <button type="button" class="btn btn-sm" data-imp="cancel">Cancel</button>
          <button type="button" class="btn btn-primary btn-sm" data-imp="save" disabled>Import</button>
        </div>
      </div>`;
    doc().body.append(backdrop);
    const q = (name) => backdrop.querySelector(`[data-imp="${name}"]`);
    let timer = 0;
    q('text').addEventListener('input', () => {
      root.clearTimeout(timer);
      timer = root.setTimeout(preview, 180);
    });
    q('separator').addEventListener('change', preview);
    q('deck').addEventListener('change', () => q('name').classList.toggle('hidden', Boolean(q('deck').value)));
    q('file').addEventListener('click', chooseFile);
    q('wrong').addEventListener('click', () => {
      splitting = true;
      showParts(true);
      q('separator').focus();
    });
    q('save').addEventListener('click', save);
    q('close').addEventListener('click', close);
    q('cancel').addEventListener('click', close);
    backdrop.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      close();
    });
    return { backdrop, q };
  }

  function showError(text) {
    const box = sheet.q('error');
    box.textContent = text;
    box.classList.toggle('hidden', !text);
  }

  /** Only what the next step needs is shown: how to split once there is text, where to put the cards once there are some. */
  function showParts(hasText) {
    const { q } = sheet;
    q('wrong').classList.toggle('hidden', !hasText || splitting);
    q('split').classList.toggle('hidden', !hasText || !splitting);
    q('where').classList.toggle('hidden', !count);
  }

  async function preview() {
    const { q } = sheet;
    const text = q('text').value;
    asked += 1;
    const mine = asked;
    const res = text.trim() ? await root.polykit.studyImport.preview({ text, separator: q('separator').value }) : { success: true, rows: [], count: 0 };
    if (mine !== asked) return;
    showError(res.success ? '' : res.message);
    count = res.success && !res.tooMany ? res.count : 0;
    showParts(Boolean(text.trim()));
    q('save').disabled = !count;
    q('save').textContent = count ? `Import ${plural(count, 'Card')}` : 'Import';
    q('count').textContent = res.success && text.trim() ? summary(res) : '';
    q('separator').options[0].textContent = res.separator && q('separator').value === 'auto' ? `Automatic: ${SEPARATOR_NAMES[res.separator]}` : 'Automatic';
    const { esc } = ctx;
    q('preview').classList.toggle('hidden', !res.rows?.length);
    q('preview').innerHTML = `<table><tbody>${(res.rows || []).map((r) => `<tr><td dir="auto">${esc(r.front)}</td><td dir="auto">${esc(r.back)}</td></tr>`).join('')}</tbody></table>${res.count > res.rows?.length ? `<p class="pk-imp-more">and ${(res.count - res.rows.length).toLocaleString()} more</p>` : ''}`;
  }

  async function chooseFile() {
    const res = await root.polykit.studyImport.openFile();
    if (res?.canceled) return undefined;
    if (!res?.success) return showError(res?.message || 'Could not open that file.');
    sheet.q('text').value = res.text;
    if (!sheet.q('name').value.trim()) sheet.q('name').value = res.name;
    return preview();
  }

  async function save() {
    const { q } = sheet;
    q('save').disabled = true;
    const res = await root.polykit.studyImport.save({ text: q('text').value, separator: q('separator').value, deckId: q('deck').value, title: q('name').value });
    q('save').disabled = false;
    if (!res?.success) return showError(res?.message || 'Could not import that list.');
    close();
    ctx.toast(`Added ${plural(res.added, 'card')} to "${res.title}"${res.repeated ? `. ${plural(res.repeated, 'card')} it already had ${res.repeated === 1 ? 'was' : 'were'} left out` : ''}`);
    return ctx.api.loadStudyHub(res.deckId);
  }

  function close() {
    sheet.backdrop.classList.add('hidden');
  }

  function open(appCtx) {
    ctx = appCtx;
    sheet ||= build();
    const { q } = sheet;
    q('text').value = '';
    q('name').value = '';
    q('name').classList.remove('hidden');
    q('separator').value = 'auto';
    splitting = false;
    q('deck').replaceChildren(new root.Option('A new deck', ''), ...(ctx.state.studyDecks || []).map((d) => new root.Option(d.title, d.id)));
    q('deck-field').classList.toggle('hidden', !ctx.state.studyDecks?.length);
    preview();
    sheet.backdrop.classList.remove('hidden');
    q('text').focus();
  }

  root.PolyKitImportCards = { open, _summary: summary };
})(typeof window !== 'undefined' ? window : globalThis);

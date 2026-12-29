// Today widget: sticky note (repeatable). Text is stored per instance by the main process.
(function attachPolyKitStickyNoteWidget(root) {
  'use strict';
  const TODAY_WIDGETS = root.PolyKitTodayWidgets?.getRegistry('today');
  if (!TODAY_WIDGETS) return;

  const SAVE_DELAY_MS = 600;
  const state = new Map(); // instance id -> { revision, text, timer, saving }

  // Markdown-lite: bold, italic, inline code, headings, bullets and checkboxes. Input is escaped first.
  function renderNote(text, esc) {
    const inline = (s) => esc(s)
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>');
    return String(text).split('\n').map((line) => {
      const check = line.match(/^\s*[-*]\s+\[([ xX])\]\s+(.*)$/);
      if (check) return `<div class="pk-note-li">${check[1] === ' ' ? '☐' : '☑'} ${inline(check[2])}</div>`;
      const bullet = line.match(/^\s*[-*]\s+(.*)$/);
      if (bullet) return `<div class="pk-note-li">• ${inline(bullet[1])}</div>`;
      const heading = line.match(/^#{1,3}\s+(.*)$/);
      if (heading) return `<div class="pk-note-h">${inline(heading[1])}</div>`;
      return `<div>${inline(line) || '<br>'}</div>`;
    }).join('');
  }

  async function save(w) {
    const note = state.get(w.instanceId);
    if (!note || note.text === note.saved || note.saving) return;
    note.saving = true;
    const text = note.text;
    const res = await w.polykit?.dashboard?.writeNote?.({ instanceId: w.instanceId, text, expectedRevision: note.revision })
      .catch((err) => ({ success: false, message: err.message }));
    note.saving = false;
    if (res?.success) {
      note.revision = res.revision;
      note.saved = text;
      if (note.text !== text) await save(w);
    } else if (res?.conflict) {
      // Keep what the user typed; the next save overwrites the newer file only after they have seen this.
      const latest = await w.polykit.dashboard.readNote(w.instanceId);
      if (latest?.success) note.revision = latest.revision;
      w.toast('This note changed elsewhere. Your text is still here; it will be saved on the next edit.');
    } else if (res) {
      w.toast(res.message || 'Could not save the note');
    }
  }

  TODAY_WIDGETS.registerWidget({
    id: 'sticky-note',
    title: 'Sticky note',
    description: 'A quick note that stays on Today. Supports **bold**, lists and checkboxes.',
    order: 120,
    multiple: true,
    fill: true,
    defaultSize: { w: 3, h: 4 },
    minSize: { w: 3, h: 3 },
    create(doc) {
      const card = doc.createElement('div');
      card.className = 'card pk-note';
      card.innerHTML = '<div class="section-heading"><span>Sticky note</span></div>'
        + '<div class="pk-note-view selectable" tabindex="0" role="button" aria-label="Edit note"></div>'
        + '<textarea class="input pk-note-input hidden" maxlength="8000" aria-label="Note text" placeholder="Write a note..."></textarea>';
      return card;
    },
    mount(el, w) {
      const view = el.querySelector('.pk-note-view');
      const input = el.querySelector('.pk-note-input');
      const note = { revision: null, text: '', saved: '', timer: null, saving: false };
      state.set(w.instanceId, note);
      const show = () => {
        view.innerHTML = note.text.trim() ? renderNote(note.text, w.esc) : '<span class="pk-muted-text">Click to write a note.</span>';
      };
      const edit = () => {
        input.value = note.text;
        view.classList.add('hidden');
        input.classList.remove('hidden');
        input.focus();
      };
      show();
      // Not over something being written: that is saved first, and says so when the note changed meanwhile.
      const load = () => w.polykit?.dashboard?.readNote?.(w.instanceId).then((res) => {
        if (!res?.success || w.signal.aborted || note.saving || note.text !== note.saved) return;
        note.text = res.text;
        note.saved = res.text;
        note.revision = res.revision;
        if (input.value !== note.text) input.value = note.text;
        show();
      });
      load();
      const stop = w.polykit?.dashboard?.onChanged?.((change) => {
        if (change?.type === 'note' && change.id === w.instanceId) load();
      });
      if (stop) w.signal.addEventListener('abort', stop, { once: true });
      view.addEventListener('click', edit, { signal: w.signal });
      view.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        edit();
      }, { signal: w.signal });
      input.addEventListener('input', () => {
        note.text = input.value;
        w.timers.clearTimeout(note.timer);
        note.timer = w.timers.setTimeout(() => save(w), SAVE_DELAY_MS);
      }, { signal: w.signal });
      input.addEventListener('blur', () => {
        input.classList.add('hidden');
        view.classList.remove('hidden');
        show();
        save(w);
      }, { signal: w.signal });
    },
    unmount(w) {
      save(w);
      state.delete(w.instanceId);
    },
    async confirmRemove(item, appCtx) {
      const res = await appCtx.polykit?.dashboard?.readNote?.(item.i);
      if (!res?.text?.trim()) return true;
      return root.PolyKitSheet.confirm({
        title: 'Remove this sticky note?',
        text: 'The text in the note is deleted with it.',
        confirmLabel: 'Delete note',
        cancelLabel: 'Keep it',
        danger: true,
      });
    },
    removed(item, appCtx) {
      appCtx.polykit?.dashboard?.deleteNote?.(item.i);
    },
  });
})(typeof window !== 'undefined' ? window : globalThis);

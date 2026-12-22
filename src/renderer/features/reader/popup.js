// PolyKit renderer feature: the small bar beside selected text or a highlight in the document reader, and the comment
// box that opens from it.
(function attachPolyKitFeatureReaderPopup(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../core/features.js');
  const GAP = 8;
  const EDGE = 8;

  const factory = pkRegistry.define('readerPopup', function createReaderPopupFeature() {
    const { COLORS } = pkRoot.PolyKitSourceDocs;
    const icon = (name) => pkRoot.PolyKitIcons.svg(name, 16);
    const LABELS = { yellow: 'Yellow', green: 'Green', blue: 'Blue', pink: 'Pink', purple: 'Purple' };

    /** `host` is the reader; the bar is placed inside it and follows nothing: scrolling closes it. */
    function create(host) {
      const el = document.createElement('div');
      el.className = 'pk-rd-popup hidden';
      el.setAttribute('role', 'toolbar');
      el.setAttribute('aria-label', 'Highlight');
      host.append(el);
      let onClose = null;

      // Pressing a button must not clear the selected text it is about.
      el.addEventListener('pointerdown', (e) => { if (!e.target.closest('textarea')) e.preventDefault(); });

      function close() {
        if (el.classList.contains('hidden')) return;
        el.classList.add('hidden');
        el.replaceChildren();
        const done = onClose;
        onClose = null;
        done?.();
      }

      /** Beside `box` (screen pixels): under it, or above when there is no room. */
      function position(box) {
        const frame = host.getBoundingClientRect();
        const { offsetWidth: w, offsetHeight: h } = el;
        const left = Math.min(frame.width - w - EDGE, Math.max(EDGE, box.left - frame.left + box.width / 2 - w / 2));
        const below = box.top - frame.top + box.height + GAP;
        const top = below + h > frame.height - EDGE ? box.top - frame.top - h - GAP : below;
        el.style.left = `${left}px`;
        el.style.top = `${Math.max(EDGE, top)}px`;
      }

      function button({ name, label, text = '', danger = false, run }) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `pk-rd-popup-btn${danger ? ' is-danger' : ''}`;
        b.innerHTML = icon(name);
        b.title = label;
        b.setAttribute('aria-label', label);
        if (text) b.append(Object.assign(document.createElement('span'), { textContent: text }));
        b.addEventListener('click', run);
        return b;
      }

      /** items: button definitions, or 'colors' for the colour dots, or 'line'. `note` is shown under them. */
      function open(box, { items, color = null, onColor, note = '', onClosed = null }) {
        close();
        onClose = onClosed;
        const row = document.createElement('div');
        row.className = 'pk-rd-popup-row';
        for (const item of items.filter(Boolean)) {
          if (item === 'line') row.append(Object.assign(document.createElement('span'), { className: 'pk-rd-popup-line' }));
          else if (item === 'colors') {
            for (const c of COLORS) {
              const dot = document.createElement('button');
              dot.type = 'button';
              dot.className = 'pk-rd-dot';
              dot.dataset.color = c;
              dot.title = `${LABELS[c]} highlight`;
              dot.setAttribute('aria-label', `${LABELS[c]} highlight`);
              dot.setAttribute('aria-pressed', String(c === color));
              dot.addEventListener('click', () => onColor(c));
              row.append(dot);
            }
          } else row.append(button(item));
        }
        el.replaceChildren(row);
        if (note) {
          const text = document.createElement('p');
          text.className = 'pk-rd-popup-note';
          text.dir = 'auto';
          text.textContent = note;
          el.append(text);
        }
        el.classList.remove('hidden');
        position(box);
      }

      /** Turns the bar into a comment box. Enter saves, Shift+Enter adds a line, Escape gives up. */
      function comment(box, { value, onSave }) {
        close();
        const area = document.createElement('textarea');
        area.className = 'input pk-rd-comment';
        area.rows = 3;
        area.maxLength = 4000;
        area.dir = 'auto';
        area.value = value;
        area.placeholder = 'Add a comment. Enter saves it.';
        area.setAttribute('aria-label', 'Comment');
        let done = false;
        const finish = (save) => {
          if (done) return;
          done = true;
          const text = area.value.trim();
          close();
          if (save && text !== value) onSave(text);
        };
        area.addEventListener('keydown', (e) => {
          e.stopPropagation();
          if (e.key === 'Escape') finish(false);
          if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
            e.preventDefault();
            finish(true);
          }
        });
        area.addEventListener('blur', () => finish(true));
        el.replaceChildren(area);
        el.classList.remove('hidden');
        position(box);
        area.focus();
      }

      return { open, close, comment, isOpen: () => !el.classList.contains('hidden'), contains: (node) => el.contains(node) };
    }

    return { create };
  });
  if (typeof module !== 'undefined' && module.exports) module.exports = { name: 'readerPopup', factory };
})(typeof window !== 'undefined' ? window : globalThis);

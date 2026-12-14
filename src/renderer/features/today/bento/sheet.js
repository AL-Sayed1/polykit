// Small modal sheet built on the app's .sheet styles, used by the Today bento screens.
(function attachPolyKitBentoSheet(global) {
  'use strict';

  let openSheet = null;

  /**
   * open({ title, text, body (Element), buttons: [{ label, primary, danger, value }] })
   * `value` may be a function; returning undefined from it keeps the sheet open.
   * Resolves with the chosen value, or null when dismissed.
   */
  function open({ title, text = '', body = null, buttons = [], wide = false } = {}) {
    openSheet?.(null);
    const doc = global.document;
    const previousFocus = doc.activeElement;
    return new Promise((resolve) => {
      const backdrop = doc.createElement('div');
      backdrop.className = 'sheet-backdrop pk-sheet-backdrop';
      const sheet = doc.createElement('div');
      sheet.className = wide ? 'sheet pk-sheet pk-sheet-wide' : 'sheet pk-sheet';
      sheet.setAttribute('role', 'dialog');
      sheet.setAttribute('aria-modal', 'true');
      sheet.setAttribute('aria-label', title);

      const heading = doc.createElement('h2');
      heading.className = 'pk-sheet-title';
      heading.textContent = title;
      sheet.appendChild(heading);
      if (text) {
        const p = doc.createElement('p');
        p.className = 'pk-sheet-text';
        p.textContent = text;
        sheet.appendChild(p);
      }
      if (body) sheet.appendChild(body);

      const row = doc.createElement('div');
      row.className = 'pk-sheet-actions';
      const close = (result) => {
        if (openSheet !== close) return;
        openSheet = null;
        doc.removeEventListener('keydown', onKey, true);
        backdrop.remove();
        previousFocus?.focus?.();
        resolve(result);
      };
      const onKey = (e) => {
        if (e.key === 'Tab') {
          const stops = [...sheet.querySelectorAll('button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])')];
          if (!stops.length) return;
          const at = stops.indexOf(doc.activeElement);
          const next = e.shiftKey
            ? (at <= 0 ? stops.length - 1 : null)
            : (at === -1 || at === stops.length - 1 ? 0 : null);
          if (next === null) return;
          e.preventDefault();
          stops[next]?.focus();
          return;
        }
        if (e.key !== 'Escape') return;
        e.preventDefault();
        e.stopPropagation();
        close(null);
      };
      for (const spec of buttons) {
        const btn = doc.createElement('button');
        btn.type = 'button';
        btn.className = spec.primary ? 'btn btn-primary btn-sm' : spec.danger ? 'btn btn-sm pk-btn-danger' : 'btn btn-sm';
        btn.textContent = spec.label;
        btn.addEventListener('click', async () => {
          const value = typeof spec.value === 'function' ? await spec.value() : spec.value;
          if (value !== undefined) close(value);
        });
        row.appendChild(btn);
      }
      sheet.appendChild(row);
      backdrop.appendChild(sheet);
      backdrop.addEventListener('pointerdown', (e) => { if (e.target === backdrop) close(null); });
      doc.addEventListener('keydown', onKey, true);
      openSheet = close;
      doc.body.appendChild(backdrop);
      (sheet.querySelector('input, textarea, select') || row.querySelector('button'))?.focus();
    });
  }

  const confirm = ({ title, text, confirmLabel = 'OK', danger = false, cancelLabel = 'Cancel' }) =>
    open({
      title,
      text,
      buttons: [
        { label: cancelLabel, value: false },
        { label: confirmLabel, value: true, primary: !danger, danger },
      ],
    }).then(Boolean);

  const api = { open, confirm, close: () => openSheet?.(null) };
  global.PolyKitSheet = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

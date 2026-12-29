// A small panel that opens under a button: a date picker, a filter, a list to choose from. core/menu.js is for plain
// lists of actions; this one holds any controls. One is open at a time. Escape, Tab past its end, a press outside or the
// button itself closes it, and focus goes back to the button.
(function attachPolyKitPopover(global) {
  'use strict';

  let current = null;
  const close = () => current?.close(false);

  /** Something that is no element, like selected words, stands in for a button: the panel goes under its box. */
  function boxAnchor(box) {
    const back = global.document.activeElement;
    return { isConnected: true, contains: () => false, setAttribute() {}, getBoundingClientRect: () => box, focus: (options) => back?.focus?.(options) };
  }

  /** open({ anchor (an element or a box { left, top, right, bottom }), label, className, build(panel, { close, reposition }), onClose }) → { panel, close, reposition }, or null when it toggled off. */
  function open({ anchor: given, label, className = '', build, onClose = null }) {
    const anchor = typeof given.getBoundingClientRect === 'function' ? given : boxAnchor(given);
    const toggled = current?.anchor === anchor;
    close();
    global.PolyKitMenu?.close();
    if (toggled) return null;
    const doc = global.document;
    const panel = doc.createElement('div');
    panel.className = `pk-popover ${className}`.trim();
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', label);

    const reposition = () => {
      if (!anchor.isConnected) return shut(false);
      const at = global.PolyKitMenu.place(anchor.getBoundingClientRect(), { width: panel.offsetWidth, height: panel.offsetHeight }, { width: global.innerWidth, height: global.innerHeight });
      panel.style.left = `${at.left}px`;
      panel.style.top = `${at.top}px`;
      return undefined;
    };
    const shut = (refocus) => {
      if (current?.panel !== panel) return;
      current = null;
      doc.removeEventListener('pointerdown', onPointer, true);
      doc.removeEventListener('keydown', onKey, true);
      doc.removeEventListener('scroll', onScroll, true);
      global.removeEventListener('resize', reposition);
      panel.remove();
      anchor.setAttribute('aria-expanded', 'false');
      if (refocus && anchor.isConnected) anchor.focus({ preventScroll: true });
      onClose?.();
    };
    const inside = (target) => panel.contains(target) || target.closest?.('.pk-menu');
    const onPointer = (e) => {
      if (!inside(e.target) && !anchor.contains(e.target)) shut(false);
    };
    const onScroll = (e) => {
      if (panel.contains(e.target)) return;
      // A box does not move with the page.
      if (anchor === given) reposition();
      else shut(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        shut(true);
      } else if (e.key === 'Tab') {
        const stops = [...panel.querySelectorAll('button, input, select, textarea, [tabindex="0"]')].filter((el) => !el.disabled && el.tabIndex >= 0 && el.offsetParent);
        const at = stops.indexOf(doc.activeElement);
        const next = e.shiftKey ? (at <= 0 ? stops.length - 1 : null) : (at === stops.length - 1 ? 0 : null);
        if (next === null || !stops.length) return;
        e.preventDefault();
        stops[next].focus();
      }
    };

    current = { panel, anchor, close: shut };
    build(panel, { close: shut, reposition });
    doc.body.appendChild(panel);
    anchor.setAttribute('aria-haspopup', 'dialog');
    anchor.setAttribute('aria-expanded', 'true');
    reposition();
    doc.addEventListener('pointerdown', onPointer, true);
    doc.addEventListener('keydown', onKey, true);
    doc.addEventListener('scroll', onScroll, true);
    global.addEventListener('resize', reposition);
    (panel.querySelector('[data-focus]') || panel.querySelector('input, button'))?.focus({ preventScroll: true });
    return { panel, close: shut, reposition };
  }

  global.PolyKitPopover = { open, close, isOpen: () => Boolean(current) };
})(typeof window !== 'undefined' ? window : globalThis);

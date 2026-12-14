// A single-column action menu anchored under a button, or at the pointer for a right-click.
// One is open at a time; Escape, Tab, an outside press, scrolling or resizing closes it.
(function attachPolyKitMenu(global) {
  'use strict';

  const GAP = 4;
  const EDGE = 8;
  let current = null;

  const clamp = (value, max) => Math.max(EDGE, Math.min(value, max));

  /**
   * Where a menu of `size` goes: under `anchor` (a rect; a point is a rect with no size), lined up
   * with its left edge, flipped upwards or to its right edge when it would leave `view`.
   */
  function place(anchor, size, view) {
    const fitsRight = anchor.left + size.width <= view.width - EDGE;
    const fitsBelow = anchor.bottom + GAP + size.height <= view.height - EDGE;
    return {
      left: clamp(fitsRight ? anchor.left : anchor.right - size.width, view.width - EDGE - size.width),
      top: clamp(fitsBelow ? anchor.bottom + GAP : anchor.top - GAP - size.height, view.height - EDGE - size.height),
    };
  }

  const close = () => current?.close(false);

  /**
   * open({ anchor (Element), point ({ x, y }, for a right-click), focusBack (Element), label,
   *        items: [{ label, danger, run } | { label, items: [...] } | { divider: true }] })
   * An item with `items` expands in place.
   * Opening the menu of the button that already shows one closes it.
   */
  function open({ anchor, point = null, focusBack = anchor, label = 'Actions', items = [] }) {
    const toggled = !point && current && current.anchor === anchor;
    close();
    if (toggled) return;
    const doc = global.document;
    const menu = doc.createElement('div');
    menu.className = 'pk-menu';
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', label);

    const shut = (refocus) => {
      if (current?.menu !== menu) return;
      current = null;
      doc.removeEventListener('pointerdown', onPointer, true);
      doc.removeEventListener('keydown', onKey, true);
      doc.removeEventListener('scroll', onScroll, true);
      global.removeEventListener('resize', onAway);
      global.removeEventListener('blur', onAway);
      menu.remove();
      anchor?.setAttribute('aria-expanded', 'false');
      if (refocus) focusBack?.focus?.();
    };

    let reposition = () => {};
    const add = (parent, item) => {
      if (item.divider) {
        const line = doc.createElement('div');
        line.className = 'pk-menu-divider';
        line.setAttribute('role', 'separator');
        parent.appendChild(line);
        return;
      }
      const button = doc.createElement('button');
      button.type = 'button';
      button.className = item.danger ? 'pk-menu-item is-danger' : 'pk-menu-item';
      button.setAttribute('role', 'menuitem');
      button.tabIndex = -1;
      button.textContent = item.label;
      parent.appendChild(button);
      if (!item.items) {
        button.addEventListener('click', () => {
          // Focus goes back first, so whatever the action focuses keeps it.
          shut(true);
          item.run();
        });
        return;
      }
      const group = doc.createElement('div');
      group.className = 'pk-menu-sub hidden';
      group.setAttribute('role', 'group');
      group.setAttribute('aria-label', item.label);
      for (const child of item.items) add(group, child);
      parent.appendChild(group);
      button.classList.add('has-sub');
      button.setAttribute('aria-expanded', 'false');
      button.pkExpand = (open) => {
        group.classList.toggle('hidden', !open);
        button.setAttribute('aria-expanded', String(open));
        reposition();
      };
      button.addEventListener('click', () => button.pkExpand(group.classList.contains('hidden')));
    };
    for (const item of items) add(menu, item);

    const choices = () => [...menu.querySelectorAll('[role="menuitem"]')].filter((el) => !el.closest('.pk-menu-sub.hidden'));
    const onPointer = (e) => {
      // A press on the opening button is left to its click, which toggles.
      if (!menu.contains(e.target) && !anchor?.contains(e.target)) shut(false);
    };
    const onScroll = (e) => { if (!menu.contains(e.target)) shut(false); };
    const onAway = () => shut(false);
    const onKey = (e) => {
      if (e.key === 'Tab') {
        shut(true);
        return;
      }
      const list = choices();
      const at = list.indexOf(doc.activeElement);
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        const focused = list[at];
        const sub = focused?.closest('.pk-menu-sub');
        const parent = focused?.pkExpand ? focused : sub?.previousElementSibling;
        if (!parent?.pkExpand) return;
        e.preventDefault();
        e.stopPropagation();
        parent.pkExpand(e.key === 'ArrowRight');
        if (e.key === 'ArrowLeft') parent.focus();
        return;
      }
      const next = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: list.length - 1 }[e.key];
      if (e.key !== 'Escape' && next === undefined) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') shut(true);
      else list[(next + list.length) % list.length]?.focus();
    };

    doc.body.appendChild(menu);
    const rect = point ? { left: point.x, right: point.x, top: point.y, bottom: point.y } : anchor.getBoundingClientRect();
    reposition = () => {
      const at = place(rect, { width: menu.offsetWidth, height: menu.offsetHeight }, { width: global.innerWidth, height: global.innerHeight });
      menu.style.left = `${at.left}px`;
      menu.style.top = `${at.top}px`;
    };
    reposition();
    anchor?.setAttribute('aria-haspopup', 'menu');
    anchor?.setAttribute('aria-expanded', 'true');
    doc.addEventListener('pointerdown', onPointer, true);
    doc.addEventListener('keydown', onKey, true);
    doc.addEventListener('scroll', onScroll, true);
    global.addEventListener('resize', onAway);
    global.addEventListener('blur', onAway);
    current = { menu, anchor, close: shut };
    choices()[0]?.focus({ preventScroll: true });
  }

  const api = { open, close, place };
  global.PolyKitMenu = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

// Desktop Kip's round menu: small pixel tiles that fly out around him and fold back, with no panel behind them.
(function (root) {
  'use strict';
  const Poses = root.PolyKitKipPetPoses;
  const { icon } = root.PolyKitKipIcons;
  const { STAND, SCALES } = root.PolyKitKipPetBody;
  const HALF_BODY = 36; // art pixels from his feet to the middle of him

  function create({ host, onPick, onClose, onChange }) {
    let closing = null;
    let items = [];
    let spots = [];
    let centre = { x: STAND.x, y: STAND.y };

    function build(next, { edge, area, size }) {
      items = next;
      centre = { x: STAND.x, y: STAND.y - HALF_BODY * SCALES[size] };
      spots = Poses.petalLayout(items.length, edge, area, Poses.RADIUS[size]);
      host.style.left = `${centre.x}px`;
      host.style.top = `${centre.y}px`;
      host.replaceChildren(...items.map((it, i) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'petal';
        b.setAttribute('role', 'menuitem');
        b.tabIndex = i === 0 ? 0 : -1;
        b.dataset.index = String(i);
        b.dataset.action = it.id;
        if (it.current) b.setAttribute('aria-current', 'true');
        b.style.setProperty('--tx', `${spots[i].x}px`);
        b.style.setProperty('--ty', `${spots[i].y}px`);
        b.style.setProperty('--i', String(i));
        b.innerHTML = icon(it.icon); // drawn from fixed grids, never user text
        const label = document.createElement('span');
        label.className = 'petal-label';
        label.textContent = it.sub || it.label;
        b.title = it.label;
        b.setAttribute('aria-label', it.sub ? `${it.label}, ${it.sub}` : it.label);
        b.append(label);
        if (i < 9) {
          const key = document.createElement('span');
          key.className = 'petal-key';
          key.setAttribute('aria-hidden', 'true');
          key.textContent = String(i + 1);
          b.setAttribute('aria-keyshortcuts', key.textContent);
          b.append(key);
        }
        return b;
      }));
    }

    /** at: { edge, area (the screen around him), size } */
    function open(next, at) {
      if (closing) clearTimeout(closing);
      closing = null;
      build(next, at);
      host.hidden = false;
      host.classList.remove('is-open');
      void host.offsetWidth; // start the bloom from the folded state
      host.classList.add('is-open');
      host.querySelector('button')?.focus();
      onChange();
    }

    function close() {
      if (host.hidden || closing) return;
      host.classList.remove('is-open');
      items = [];
      onChange();
      closing = setTimeout(() => {
        closing = null;
        host.hidden = true;
        host.replaceChildren();
      }, 220);
    }

    /** Click-catching rectangles, in window coordinates. */
    const rects = () => (items.length ? spots.map((s) => ({
      x: centre.x + s.x - Poses.PETAL.width / 2,
      y: centre.y + s.y - Poses.PETAL.height / 2,
      width: Poses.PETAL.width,
      height: Poses.PETAL.height,
    })) : []);

    host.addEventListener('click', (e) => {
      const btn = e.target.closest('.petal');
      const it = btn && items[Number(btn.dataset.index)];
      if (it) onPick(it);
    });
    host.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      // 1 to 9 picks that petal; read by key position too, so it works on an Arabic keyboard.
      const digit = /^[1-9]$/.test(e.key) ? e.key : /^(?:Digit|Numpad)([1-9])$/.exec(e.code || '')?.[1];
      if (digit && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey) {
        e.preventDefault();
        const it = items[Number(digit) - 1];
        if (it && !e.repeat) onPick(it);
        return;
      }
      const buttons = [...host.querySelectorAll('button')];
      const at = Math.max(0, buttons.indexOf(document.activeElement));
      const next = Poses.ringIndex(at, e.key, buttons.length);
      if (next === at) return;
      e.preventDefault();
      buttons.forEach((b, i) => { b.tabIndex = i === next ? 0 : -1; });
      buttons[next].focus();
    });

    return { open, close, rects, isOpen: () => items.length > 0, destroy: () => closing && clearTimeout(closing) };
  }

  root.PolyKitKipPetals = { create };
})(window);

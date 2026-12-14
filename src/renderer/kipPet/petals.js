// Desktop Kip's petals: round buttons that bloom out around him like petals and fold back, with no panel behind them.
(function (root) {
  'use strict';
  const Poses = root.PolyKitKipPetPoses;
  const CENTRE = { x: 230, y: 216 }; // middle of his body inside the 460 px stage
  // 24 px line icons in the app's style; they take the button's text colour.
  const ICONS = {
    note: '<path d="M5 3.5h10l4 4v13H5z"/><path d="M8.5 11h7M8.5 15h5"/>',
    task: '<rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="M8 12.5l3 3 5-6"/>',
    pomodoro: '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 6V3M9 4.5l3 1.5 3-1.5"/>',
    spotlight: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L20 20"/>',
    study: '<path d="M12 6c-2-1.500-5-2-8-1.500v13c3-.500 6 0 8 1.500 2-1.500 5-2 8-1.500v-13c-3-.500-6 0-8 1.500zM12 6v13"/>',
    dock: '<path d="M12 3.500v11M7.500 10.500L12 15l4.500-4.500M4.500 19.500h15"/>',
    back: '<path d="M19.500 12h-15M10 6.500L4.500 12l5.500 5.500"/>',
    timer: '<circle cx="12" cy="13" r="7.500"/><path d="M12 9.500V13l2.500 1.500M9.500 2.500h5"/>',
    stop: '<rect x="6" y="6" width="12" height="12" rx="2.500"/>',
    colour: '<path d="M14 6l4 4M12.500 7.500L5 15v4h4l7.500-7.500M15.500 4.500a2.100 2.100 0 013 3L17 9l-3-3z"/>',
    small: '<rect x="8.500" y="9" width="7" height="6" rx="1.500"/>',
    normal: '<rect x="6" y="7" width="12" height="10" rx="2"/>',
    large: '<rect x="3.500" y="4.500" width="17" height="15" rx="2.500"/>',
    tuck: '<path d="M19.500 4v16M3.500 12h11M10.500 7.500L15 12l-4.500 4.500"/>',
    custom: '<path d="M4 20l4.500-1L19 8.500a2.100 2.100 0 00-3-3L5.500 16zM14 7.500l3 3"/>',
  };
  const svg = (name) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;

  function create({ host, onPick, onClose, onChange }) {
    let closing = null;
    let items = [];
    let spots = [];

    function build(next, edge, area) {
      items = next;
      spots = Poses.petalLayout(items.length, edge, area);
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
        b.innerHTML = svg(it.icon); // fixed strings from ICONS, never user text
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

    function open(next, edge, area) {
      if (closing) clearTimeout(closing);
      closing = null;
      build(next, edge, area);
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

    /** Click-catching rectangles, in stage coordinates. */
    const rects = () => (items.length ? spots.map((s) => ({
      x: CENTRE.x + s.x - Poses.PETAL.width / 2,
      y: CENTRE.y + s.y - Poses.PETAL.height / 2,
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

  root.PolyKitKipPetals = { create, CENTRE, iconSvg: svg };
})(window);

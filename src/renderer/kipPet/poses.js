// Pure logic for desktop Kip: which buttons his round menu has, where each one sits and its keyboard order, and where
// his bubble goes. No DOM, so it is unit-tested in Node.
(function (root) {
  'use strict';

  const PETAL = { width: 60, height: 60 };
  const RADIUS = { small: 132, normal: 156, large: 184 };

  const mmss = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
  const item = (id, label, icon, extra = {}) => ({ id, label, icon, ...extra });

  /** The buttons of a ring: 'main', 'timer' or 'size'. `snap` is what the main window last published. */
  function petalSet(kind, snap = {}, { size = 'normal', tucked = false } = {}) {
    const { pomodoro: p, countdown, dueCards } = snap || {};
    if (kind === 'timer') {
      return [
        ...[5, 10, 15].map((m) => item('countdown', `${m} min`, 'timer', { minutes: m })),
        item('custom', 'Custom', 'custom'),
        ...(countdown ? [item('countdown', 'Stop', 'stop', { minutes: 0 })] : []),
        item('back', 'Back', 'back'),
      ];
    }
    if (kind === 'size') {
      return [
        ...['small', 'normal', 'large'].map((s) => item('size', s[0].toUpperCase() + s.slice(1), s, { size: s, current: s === size })),
        item('dockBack', 'Dock', 'dock'),
        item('back', 'Back', 'back'),
      ];
    }
    const running = p && (p.active || p.paused);
    return [
      item('quickTask', 'Task', 'tasks'),
      item('quickNote', 'Note', 'note'),
      // Idle, it opens the setup panel; running, it pauses and resumes in one press.
      running ? item('togglePomodoro', p.paused ? 'Resume' : 'Pause', p.paused ? 'play' : 'pause', { sub: mmss(p.left) }) : item('pomodoroSetup', 'Focus', 'focus'),
      item('timer', 'Timer', 'timer', { sub: countdown ? mmss(countdown.left) : '' }),
      item('pickColor', 'Colour', 'colour'),
      item('spotlight', 'Search', 'search'),
      item('studyHub', 'Study', 'cards', { sub: dueCards > 0 ? `${dueCards} due` : '' }),
      item('tuck', tucked ? 'Come out' : 'Tuck', tucked ? 'comeOut' : 'tuck'),
    ];
  }

  const AREA_MARGIN = 6; // room for the hover growth

  /**
   * Where each button sits, as offsets from the centre of Kip's body, fanning into the free side. `area` is the
   * screen around him in the same units: a fan that would be cut off is turned (up to half a circle, the least
   * that works) to where it all fits, and whatever still sticks out is pushed back inside.
   */
  function petalLayout(count, edge = 'bottom', area = null, radius = RADIUS.normal) {
    const [from, to] = edge === 'left' ? [-102, 102] : edge === 'right' ? [282, 78] : [-190, 10];
    const dir = Math.sign(to - from);
    const gap = count > 1 ? Math.min(Math.abs(to - from) / (count - 1), 36) : 0;
    const start = (from + to) / 2 - (dir * gap * (count - 1)) / 2;
    const fan = (turn) => Array.from({ length: count }, (_, i) => {
      const angle = start + turn + dir * gap * i;
      const rad = (angle * Math.PI) / 180;
      return { angle, x: Math.round(Math.cos(rad) * radius), y: Math.round(Math.sin(rad) * radius) };
    });
    if (!area) return fan(0);
    const hx = PETAL.width / 2 + AREA_MARGIN;
    const hy = PETAL.height / 2 + AREA_MARGIN;
    const clip = (v, lo, hi) => Math.round(Math.min(Math.max(v, lo), Math.max(lo, hi)));
    const fits = (s) => s.x >= area.left + hx && s.x <= area.right - hx && s.y >= area.top + hy && s.y <= area.bottom - hy;
    for (let t = 0; t <= 180; t += 6) {
      for (const turn of t ? [t, -t] : [0]) {
        const spots = fan(turn);
        if (spots.every(fits)) return spots;
      }
    }
    return fan(0).map((s) => ({ ...s, x: clip(s.x, area.left + hx, area.right - hx), y: clip(s.y, area.top + hy, area.bottom - hy) }));
  }

  /** Arrows walk round the ring (and wrap); Home and End jump to its ends. Returns the new index. */
  function ringIndex(index, key, count) {
    if (key === 'ArrowRight' || key === 'ArrowDown') return (index + 1) % count;
    if (key === 'ArrowLeft' || key === 'ArrowUp') return (index - 1 + count) % count;
    if (key === 'Home') return 0;
    if (key === 'End') return count - 1;
    return index;
  }

  /**
   * Where his bubble goes, in his window: beside him (he ends at `edge`) while he is at the `side` of the screen,
   * else over his `head`, with the tail on the `middle` of him. `view` is the part of the window that is on the screen,
   * and `at(width, height)` the bubble's top-left corner.
   */
  function bubbleSpot({ side = '', edge, mouth, head, middle, view }) {
    const y = (v) => Math.max(view.top, v);
    if (side) {
      const left = side === 'left';
      const from = edge + (left ? 14 : -14);
      return { tail: side, maxWidth: Math.min(290, left ? view.right - from : from - view.left), at: (w, h) => [left ? from : from - w, y(mouth - h + 18)] };
    }
    const x = (w) => Math.min(Math.max(middle - w / 2, view.left), Math.max(view.left, view.right - w));
    return { tail: 'down', maxHeight: head - 8 - view.top, tailAt: (w) => (middle - x(w)) / w, maxWidth: Math.min(300, view.right - view.left), at: (w, h) => [x(w), y(head - h - 8)] };
  }

  const api = { PETAL, RADIUS, petalSet, petalLayout, ringIndex, bubbleSpot };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.PolyKitKipPetPoses = api;
})(typeof window !== 'undefined' ? window : globalThis);

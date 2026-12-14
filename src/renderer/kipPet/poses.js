// Pure logic for desktop Kip's body: which limb frame and transform each pose uses, which CRT face he wears,
// the petal ring and its keyboard order, and the petting gesture. No DOM, so it is unit-tested in Node.
// Kip has NO legs at rest; legs are a special move that grows in and retracts again.
(function (root) {
  'use strict';

  const SHEET = { src: '../../assets/kip-pet/kip_limbs.png', cols: 7, rows: 2, frameW: 184, frameH: 168 };
  const FRAMES = { walk: [0, 1, 2, 3, 4, 5], grow: [6, 7], wave: [8, 9], carried: 10, dangleLeft: 11, dangleRight: 12 };
  const LIFT = 30; // how far his legs push him up, so his feet meet the floor
  const IDLE_CURIOUS_MS = 20000;
  const IDLE_SLEEPY_MS = 60000;
  const PETAL = { width: 60, height: 60 };
  const PETAL_RADIUS = 144;

  function framePosition(index) {
    return { x: -(index % SHEET.cols) * SHEET.frameW, y: -Math.floor(index / SHEET.cols) * SHEET.frameH };
  }

  const lean = (edge) => (edge === 'left' ? -6 : edge === 'right' ? 6 : 0);

  /**
   * Limb frame (null = no legs or arms drawn) plus the body transform for a pose.
   * pose: idle | sleep | walk | grow | wave | dangle | carried | flying | tucked. vx tilts him in flight.
   */
  function bodyFor(pose, { edge = 'bottom', step = 0, vx = 0 } = {}) {
    if (pose === 'walk') {
      const i = ((step % 6) + 6) % 6;
      const s = Math.sin((i / 6) * Math.PI * 2);
      return { frame: FRAMES.walk[i], oy: -LIFT - Math.abs(s) * 2.5, rot: s * 2 };
    }
    if (pose === 'grow') return { frame: FRAMES.grow[Math.min(Math.max(step, 0), 1)], oy: step > 0 ? -LIFT : -LIFT / 2, rot: 0 };
    if (pose === 'wave') return { frame: FRAMES.wave[step % 2], oy: -LIFT, rot: -1 };
    if (pose === 'carried') return { frame: FRAMES.carried, oy: -6, rot: 0 };
    if (pose === 'flying') return { frame: FRAMES.carried, oy: -6, rot: Math.max(-28, Math.min(28, vx / 55)) };
    if (pose === 'dangle') return { frame: edge === 'right' ? FRAMES.dangleRight : FRAMES.dangleLeft, oy: 0, rot: lean(edge) };
    if (pose === 'tucked') return { frame: null, oy: 0, rot: -lean(edge) * 1.6 };
    if (pose === 'sleep') return { frame: null, oy: 3, rot: edge === 'bottom' ? 2 : lean(edge) / 2 };
    return { frame: null, oy: 0, rot: lean(edge) / 2 };
  }

  /** The CRT face for the moment. Returns null to keep the face the main window picked. */
  function chooseFace({ pose = 'idle', hovering = false, dropping = false, petting = false, dizzy = false, menuOpen = false, quiet = false, idleMs = 0 } = {}) {
    if (dizzy) return 'dizzy';
    if (pose === 'carried' || pose === 'flying') return 'carried';
    if (petting || dropping) return 'playful';
    if (quiet) return null; // a focus session: he stays composed
    if (hovering || pose === 'wave') return 'playful';
    if (menuOpen) return 'curious';
    if (pose === 'walk' || pose === 'dangle') return null;
    if (idleMs >= IDLE_SLEEPY_MS) return 'sleepy';
    if (idleMs >= IDLE_CURIOUS_MS) return 'curious';
    return null;
  }

  /** Sleeping lies down on the bottom edge only. */
  function restingPose(idleMs) {
    return idleMs >= IDLE_SLEEPY_MS ? 'sleep' : 'idle';
  }

  const mmss = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
  const item = (id, label, icon, extra = {}) => ({ id, label, icon, ...extra });

  /** The petals for a ring: 'main', 'timer' or 'size'. `snap` is what the main window last published. */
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
      item('quickTask', 'Task', 'task'),
      item('quickNote', 'Note', 'note'),
      // Idle, it opens the setup panel; running, it pauses and resumes in one press.
      running ? item('togglePomodoro', p.paused ? 'Resume' : 'Pause', 'pomodoro', { sub: mmss(p.left) }) : item('pomodoroSetup', 'Focus', 'pomodoro'),
      item('timer', 'Timer', 'timer', { sub: countdown ? mmss(countdown.left) : '' }),
      item('pickColor', 'Colour', 'colour'),
      item('spotlight', 'Search', 'spotlight'),
      item('studyHub', 'Study', 'study', { sub: dueCards > 0 ? `${dueCards} due` : '' }),
      item('tuck', tucked ? 'Come out' : 'Tuck away', 'tuck'),
    ];
  }

  const AREA_MARGIN = 6; // room for the hover growth

  /**
   * Where each petal sits, as offsets from the centre of Kip's body, fanning into the free side. `area` is the
   * screen around him in the same units: a fan that would be cut off is turned (up to half a circle, the least
   * that works) to where it all fits, and whatever still sticks out is pushed back inside.
   */
  function petalLayout(count, edge = 'bottom', area = null, radius = PETAL_RADIUS) {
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

  /**
   * How far a hit may squash him: gentler the smaller he already is, so no squash or throw makes him read
   * smaller than his small size.
   */
  function squashFor(strength, scale) {
    const limit = Math.max(0.05, Math.min(0.14, 1 - 0.75 / (scale || 1)));
    return Math.min(limit, Math.max(0, strength) / 6000);
  }

  /** Arrows walk round the ring (and wrap); Home and End jump to its ends. Returns the new index. */
  function ringIndex(index, key, count) {
    if (key === 'ArrowRight' || key === 'ArrowDown') return (index + 1) % count;
    if (key === 'ArrowLeft' || key === 'ArrowUp') return (index - 1 + count) % count;
    if (key === 'Home') return 0;
    if (key === 'End') return count - 1;
    return index;
  }

  /** Rubbing the pointer back and forth over him is petting: returns true when it counts. */
  function createRub({ turns = 4, windowMs = 1200, minPx = 6 } = {}) {
    let x = null;
    let dir = 0;
    let stamps = [];
    return (nextX, t) => {
      if (x === null) x = nextX;
      if (Math.abs(nextX - x) < minPx) return false;
      const d = Math.sign(nextX - x);
      x = nextX;
      if (dir && d !== dir) stamps.push(t);
      dir = d;
      stamps = stamps.filter((s) => t - s <= windowMs);
      if (stamps.length < turns) return false;
      stamps = [];
      return true;
    };
  }

  // Poses in which he is staying put. Carried, flying, landing or walking, a moving pointer is not petting.
  const SETTLED = new Set(['idle', 'sleep', 'wave', 'dangle', 'tucked']);
  const SETTLE_MS = 900;

  /**
   * Petting is a rub with no button held on a Kip who has been staying put for a moment. `x` is a screen
   * position, so a window moving under a still pointer is not a rub. Call `pose` on every change of pose.
   */
  function createPetting(t0 = 0) {
    let rub = createRub();
    let settled = true;
    let since = t0;
    return {
      pose(next, t) {
        if (SETTLED.has(next) === settled) return;
        settled = !settled;
        since = t;
        rub = createRub();
      },
      move(x, t, buttons = 0) {
        if (!settled || buttons || t - since < SETTLE_MS) {
          rub = createRub();
          return false;
        }
        return rub(x, t);
      },
    };
  }

  /** Eye offset in screen units from the pointer's offset (px) to the CRT centre; clamped so eyes stay on the glass. */
  function eyeOffset(dxPx, dyPx, max = 4) {
    const norm = (v) => Math.max(-1, Math.min(1, v / 60));
    return { x: +(norm(dxPx) * max).toFixed(2), y: +(norm(dyPx) * max * 0.75).toFixed(2) };
  }

  const api = {
    SHEET, FRAMES, LIFT, PETAL, PETAL_RADIUS, IDLE_CURIOUS_MS, IDLE_SLEEPY_MS,
    framePosition, bodyFor, chooseFace, restingPose, petalSet, petalLayout, squashFor, ringIndex, createRub, createPetting, eyeOffset,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.PolyKitKipPetPoses = api;
})(typeof window !== 'undefined' ? window : globalThis);

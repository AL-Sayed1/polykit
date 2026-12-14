// Kip's CRT Pomodoro screen (B7): live countdown, phase and progress in phosphor colours. Used by the Today
// card and by desktop Kip. `renderPomodoroScreen` draws it once; `updatePomodoroScreen` then edits the text and
// bar in place every second, so the scene is never rebuilt on a tick.
(function (root) {
  'use strict';

  const PHASE_TEXT = { focus: 'FOCUS', short_break: 'BREAK', long_break: 'LONG BREAK', timer: 'TIMER' };
  const BAR_X = 129.5;
  const BAR_W = 69;
  const noDashes = (s) => String(s == null ? '' : s).replace(/\s*[\u2013\u2014]\s*/g, ', ');
  const escXml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const clock = (sec) => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;

  /** Seconds left, from the app's Pomodoro state (derived from the end time while it runs). */
  function secondsLeft(p, now = Date.now()) {
    if (p.active && !p.paused && p.endTs) return Math.max(0, Math.ceil((p.endTs - now) / 1000));
    return Math.max(0, Number(p.remainingSec) || 0);
  }

  /** What the screen shows. Input is a plain summary: { active, paused, phase, left, total, label, cycle, cycles }. */
  function viewFrom(p = {}) {
    const running = Boolean(p.active || p.paused);
    const total = Math.max(1, Number(p.total) || 1);
    const left = Math.min(total, Math.max(0, Number(p.left) || 0));
    const base = running ? PHASE_TEXT[p.phase] || 'FOCUS' : 'READY';
    const label = noDashes(p.label).trim().toUpperCase().slice(0, 22);
    return {
      state: !running ? 'ready' : p.phase === 'focus' || !PHASE_TEXT[p.phase] ? 'focus' : 'break',
      paused: Boolean(p.paused),
      phaseText: p.paused ? `${base} PAUSED` : base,
      timeText: clock(left),
      pct: running ? Math.round(((total - left) / total) * 1000) / 10 : 0,
      sub: !running ? 'PRESS START' : label || `ROUND ${Number(p.cycle) || 1} OF ${Number(p.cycles) || 4}`,
    };
  }

  function fromAppState(p, now = Date.now()) {
    const cfg = (p && p.config) || {};
    return viewFrom({
      active: p.active, paused: p.paused, phase: p.phase, left: secondsLeft(p, now),
      total: p.totalSec || (Number(cfg.focus_minutes) || 25) * 60, label: p.label, cycle: p.cycle, cycles: cfg.cycles_before_long_break,
    });
  }

  /** The view while a timer or countdown is running or paused, else null (Kip keeps his face). */
  function timeScreen(p, countdown = null, now = Date.now()) {
    if (p && (p.active || p.paused)) return fromAppState(p, now);
    const left = countdown ? Math.ceil((countdown.endTs - now) / 1000) : 0;
    return timeScreenFrom(null, left > 0 ? { left, total: countdown.totalSec } : null);
  }

  /** Pomodoro first, else desktop Kip's countdown ({ left, total }), else null. */
  function timeScreenFrom(pomodoro, countdown) {
    if (pomodoro && (pomodoro.active || pomodoro.paused)) return viewFrom(pomodoro);
    if (countdown && countdown.left > 0) return viewFrom({ active: true, phase: 'timer', left: countdown.left, total: countdown.total, label: 'COUNTDOWN' });
    return null;
  }

  function renderPomodoroScreen(view) {
    const v = view || viewFrom({});
    return `
      <g class="pomo-screen ${v.paused ? 'is-paused' : ''}" data-state="${v.state}">
        <text data-pomo-phase x="164" y="91" text-anchor="middle" fill="#FFBE55" font-family="var(--font-mono)" font-size="8.4" font-weight="700" letter-spacing="1.3">${escXml(v.phaseText)}</text>
        <text data-pomo-time x="164" y="126" text-anchor="middle" fill="#FFF3D1" font-family="var(--font-mono)" font-size="29" font-weight="700">${escXml(v.timeText)}</text>
        <rect x="128" y="134" width="72" height="6" rx="3" fill="none" stroke="#FFBE55" stroke-width="1.2" opacity="0.75" />
        <rect data-pomo-fill x="${BAR_X}" y="135.5" width="${(BAR_W * v.pct / 100).toFixed(1)}" height="3" rx="1.5" fill="#FFBE55" />
        <text data-pomo-sub x="164" y="150" text-anchor="middle" fill="#E09132" font-family="var(--font-mono)" font-size="6.8" font-weight="700" letter-spacing="0.8">${escXml(v.sub)}</text>
      </g>`;
  }

  /** Edits an existing Pomodoro screen. Returns false when the element does not hold one (caller redraws). */
  function updatePomodoroScreen(contentEl, view) {
    const screen = contentEl && contentEl.querySelector && contentEl.querySelector('.pomo-screen');
    if (!screen) return false;
    const setText = (sel, text) => {
      const el = screen.querySelector(sel);
      if (el && el.textContent !== text) el.textContent = text;
    };
    setText('[data-pomo-phase]', view.phaseText);
    setText('[data-pomo-time]', view.timeText);
    setText('[data-pomo-sub]', view.sub);
    const fill = screen.querySelector('[data-pomo-fill]');
    const width = (BAR_W * view.pct / 100).toFixed(1);
    if (fill && fill.getAttribute('width') !== width) fill.setAttribute('width', width);
    screen.classList.toggle('is-paused', view.paused);
    if (screen.getAttribute('data-state') !== view.state) screen.setAttribute('data-state', view.state);
    return true;
  }

  const api = { viewFrom, fromAppState, timeScreen, timeScreenFrom, secondsLeft, renderPomodoroScreen, updatePomodoroScreen, clock };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.PolyKitKipPomodoroScreen = api;
})(typeof window !== 'undefined' ? window : globalThis);

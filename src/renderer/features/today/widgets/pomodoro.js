// Today widget: the Pomodoro timer, with the same controls as the top-bar timer and its sheet.
(function attachPolyKitPomodoroWidget(root) {
  'use strict';
  const TODAY_WIDGETS = root.PolyKitTodayWidgets?.getRegistry('today');
  if (!TODAY_WIDGETS) return;

  const PHASES = { focus: 'Focus', short_break: 'Short break', long_break: 'Long break' };

  function remaining(p) {
    if (p.active && !p.paused && p.endTs) return Math.max(0, Math.ceil((p.endTs - Date.now()) / 1000));
    return Math.max(0, Number(p.remainingSec) || 0);
  }

  // Sprint, Classic and Deep Focus as focus:short:long minutes, the same as in the Pomodoro sheet.
  const PRESETS = [['15:3:10', 'Sprint'], ['25:5:15', 'Classic'], ['50:10:20', 'Deep Focus']];

  const clock = (sec) => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;

  /** One pip per round before the long break: filled once its focus session is behind you. */
  function renderRounds(card, p) {
    const rounds = Math.max(1, Number(p.config?.cycles_before_long_break) || 4);
    const done = Math.min(rounds, p.phase === 'focus' ? p.cycle - 1 : p.cycle);
    const host = card.querySelector('.pk-pomo-cycle');
    while (host.children.length < rounds) host.append(host.ownerDocument.createElement('i'));
    while (host.children.length > rounds) host.lastChild.remove();
    [...host.children].forEach((pip, i) => {
      pip.className = i < done ? 'is-done' : p.phase === 'focus' && i === done ? 'is-current' : '';
    });
    const text = `Round ${p.cycle} of ${rounds}`;
    host.setAttribute('aria-label', text);
    host.title = text;
  }

  function render(w) {
    const p = w.state.pomodoro;
    const card = w.root;
    const left = remaining(p);
    const total = Math.max(1, Number(p.totalSec) || 1);
    const running = p.active && !p.paused;
    const idle = !p.active && !p.paused;
    card.dataset.phase = p.phase;
    card.dataset.run = running ? 'running' : p.paused ? 'paused' : 'idle';
    card.querySelector('.pk-pomo-phase').textContent = PHASES[p.phase] || 'Focus';
    renderRounds(card, p);
    card.querySelector('.pk-pomo-time').textContent = clock(left);
    // pathLength is 100, so the offset is the share still to go.
    card.querySelector('.pk-pomo-fill').style.strokeDashoffset = String(Math.max(0, Math.min(100, (left / total) * 100)));
    const presets = idle && p.phase === 'focus';
    card.querySelector('.pk-pomo-presets').hidden = !presets;
    const label = card.querySelector('.pk-pomo-label');
    label.hidden = presets;
    label.textContent = p.label || (running ? 'In progress' : p.paused ? 'Paused' : 'Ready when you are');
    for (const pill of card.querySelectorAll('[data-preset]')) {
      pill.setAttribute('aria-pressed', String(Number(pill.dataset.preset.split(':')[0]) === Number(p.config?.focus_minutes)));
    }
    card.querySelector('.pk-pomo-done').textContent = `${Number(p.completedToday) || 0} done today`;
    const main = card.querySelector('[data-pomo="main"]');
    main.textContent = running ? 'Pause' : p.paused ? 'Resume' : 'Start';
    main.dataset.action = running ? 'pause' : p.paused ? 'resume' : 'start';
    card.querySelector('[data-pomo="reset"]').disabled = !p.active && !p.paused && left === total;
    const arcadeBtn = card.querySelector('[data-pomo="arcade"]');
    if (arcadeBtn) arcadeBtn.hidden = !Boolean(p.breakGameUnlocked && p.assignedBreakGameId);
  }

  TODAY_WIDGETS.registerWidget({
    id: 'pomodoro-timer',
    title: 'Pomodoro',
    description: 'Start, pause and skip focus sessions without leaving Today.',
    order: 150,
    multiple: true,
    single: true,
    defaultSize: { w: 4, h: 5 },
    minSize: { w: 3, h: 4 },
    create(doc) {
      const card = doc.createElement('div');
      card.className = 'card pk-pomo';
      card.innerHTML = `
        <div class="pk-pomo-head"><span class="pk-pomo-phase"></span><span class="pk-pomo-cycle" role="img"></span></div>
        <div class="pk-pomo-dial">
          <svg viewBox="0 0 120 120" aria-hidden="true">
            <circle class="pk-pomo-ticks" cx="60" cy="60" r="56" pathLength="60"></circle>
            <circle class="pk-pomo-ticks is-major" cx="60" cy="60" r="55" pathLength="12"></circle>
            <circle class="pk-pomo-track" cx="60" cy="60" r="46"></circle>
            <circle class="pk-pomo-fill" cx="60" cy="60" r="46" pathLength="100"></circle>
          </svg>
          <div class="pk-pomo-time mono" role="timer" aria-live="off"></div>
        </div>
        <div class="pk-pomo-slot">
          <div class="pk-pomo-presets" role="group" aria-label="Focus length">${PRESETS.map(([preset, name]) =>
            `<button type="button" data-pomo="preset" data-preset="${preset}" title="${name}">${preset.split(':')[0]}m</button>`).join('')}</div>
          <div class="pk-pomo-label"></div>
        </div>
        <div class="pk-pomo-actions">
          <button type="button" class="btn btn-primary btn-sm" data-pomo="main"></button>
          <button type="button" class="btn btn-sm" data-pomo="skip">Skip</button>
          <button type="button" class="btn btn-ghost btn-sm" data-pomo="reset">Reset</button>
        </div>
        <div class="pk-pomo-foot"><span class="pk-pomo-done"></span><div class="row-flex" style="gap:4px;"><button type="button" class="btn btn-primary btn-xs" data-pomo="arcade" hidden>Play Break Game</button><button type="button" class="btn btn-ghost btn-xs" data-pomo="settings">Settings</button></div></div>`;
      return card;
    },
    mount(el, w) {
      const timer = w.features.pomodoro;
      el.addEventListener('click', async (e) => {
        const button = e.target.closest('[data-pomo]');
        if (!button) return;
        const action = button.dataset.pomo === 'main' ? button.dataset.action : button.dataset.pomo;
        if (action === 'start') timer.startPomodoroPhase();
        else if (action === 'pause') timer.pausePomodoroTimer();
        else if (action === 'resume') timer.resumePomodoroTimer();
        else if (action === 'skip') {
          const p = w.state.pomodoro;
          if ((!p?.active && !p?.paused) || await root.PolyKitSheet.confirm({ title: 'Skip current Pomodoro phase?', text: 'Your current timer progress will be skipped.', confirmLabel: 'Skip phase', danger: true })) {
            timer.skipPomodoroPhase();
          }
        } else if (action === 'reset') {
          const p = w.state.pomodoro;
          if ((!p?.active && !p?.paused) || await root.PolyKitSheet.confirm({ title: 'Reset Pomodoro timer?', text: 'Your active timer progress and round count will reset to Round 1.', confirmLabel: 'Reset timer', danger: true })) {
            timer.resetPomodoroTimer();
          }
        } else if (action === 'arcade') root.document.getElementById('btn-pomo-play-break-game')?.click();
        else if (action === 'settings') timer.openPomodoroSheet();
        else if (action === 'preset') timer.applyPomodoroPreset(button.dataset.preset);
        render(w);
      }, { signal: w.signal });
      const syncTick = () => {
        const p = w.state.pomodoro;
        const needTick = w.state.view === 'dashboard' && Boolean(p?.active && !p?.paused);
        if (needTick && !w.tick) w.tick = w.timers.setInterval(() => render(w), 1000);
        else if (!needTick && w.tick) {
          w.timers.clearInterval(w.tick);
          w.tick = null;
        }
      };
      // The toolbar timer and the sheet change it too.
      el.ownerDocument.addEventListener('polykit:pomodoro', () => { render(w); syncTick(); }, { signal: w.signal });
      w.syncTick = syncTick;
      render(w);
      syncTick();
    },
    update: (_data, w) => { render(w); w.syncTick?.(); },
    onShow(w) {
      render(w);
      w.syncTick?.();
    },
    onHide(w) {
      if (!w.tick) return;
      w.timers.clearInterval(w.tick);
      w.tick = null;
    },
  });
})(typeof window !== 'undefined' ? window : globalThis);

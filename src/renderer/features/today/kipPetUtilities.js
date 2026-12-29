// Main-window side of desktop Kip's tools: what his round menu and bubbles do, and the countdown. What he says and
// when is in kipVoice.js.
(function (root) {
  'use strict';

  function create({ appCtx, changed }) {
    const { state } = appCtx;
    const appApi = appCtx.api;
    const Voice = appCtx.features.todayKipVoice;
    const Reminders = root.PolyKitKipReminders;

    const announce = () => root.document.dispatchEvent(new CustomEvent('polykit:pomodoro', { detail: {} }));

    function setCountdown(minutes) {
      state.kipCountdown = Reminders.startCountdown(minutes);
      announce();
      changed();
    }

    function runAction({ id, payload = {} }) {
      if (id === 'togglePomodoro') return Voice.kipDo('pause');
      if (id === 'timer') return setCountdown(payload.minutes);
      if (id === 'bubble') return Voice.kipDo(payload.kind);
      if (id === 'dismiss') return Voice.kipDismissed();
      if (id === 'said') return Voice.kipTick(); // his bubble is gone: whatever comes next
      if (id === 'studyHub') return Voice.kipDo('study');
      if (id === 'touch') return Voice.kipTouched(payload.what, payload);
      return undefined;
    }

    /** Once a second while a countdown runs or he is out: ends the countdown when its time is up. */
    function tick() {
      const c = state.kipCountdown;
      if (!c) return;
      if (Reminders.countdownLeft(c) <= 0) {
        state.kipCountdown = null;
        const vars = { timerMinutes: c.minutes, timerPlural: c.minutes === 1 ? '' : 's' };
        if (!Voice.kipHappened('timerUp', { vars })) {
          const up = `Your ${c.minutes} minute timer is up.`;
          appApi.toast(up);
          if (!root.document.hasFocus()) root.polykit?.notifier?.send?.({ title: 'PolyKit', body: up })?.catch?.(() => {});
        }
      }
      announce();
    }

    return { runAction, tick, countdownActive: () => Boolean(state.kipCountdown), countdownLeft: () => Reminders.countdownLeft(state.kipCountdown) };
  }

  root.PolyKitKipPetUtilities = { create };
})(typeof window !== 'undefined' ? window : globalThis);

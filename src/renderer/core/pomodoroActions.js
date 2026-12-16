// Pomodoro actions (UMD): what addons offer from the timer (api.pomodoro.addAction, core/addons.js). Each one shows in
// the Pomodoro sheet and on Today's Pomodoro card while its when(state) says so (by default, in any break). With no
// addon nothing here shows. (Addons put their own buttons in the top bar: core/topbarButtons.js.)
(function attachPolyKitPomodoroActions(global) {
  'use strict';

  let appCtx = null;
  let started = false;

  const doc = () => global.document;
  const $ = (id) => doc()?.getElementById(id) || null;
  const slots = () => global.PolyKitAddonSlots;

  /** The actions to offer now. */
  function available(state = appCtx?.state) {
    return state?.pomodoro ? slots()?.visiblePomodoroActions?.(state.pomodoro) || [] : [];
  }

  function run(key) {
    const action = (slots()?.pomodoroActions?.() || []).find((a) => a.key === key);
    if (!action) return false;
    appCtx?.features?.pomodoro?.closePomodoroSheet?.();
    Promise.resolve()
      .then(() => action.run())
      .catch((err) => console.error(`[addons] ${action.addonId} Pomodoro action:`, err));
    return true;
  }

  function button(action, className, text) {
    const btn = doc().createElement('button');
    btn.type = 'button';
    btn.className = className;
    btn.dataset.pomoAction = action.key;
    btn.title = action.title || action.label;
    const icon = action.icon ? global.PolyKitTopbarButtons?.iconNode(action.icon) : null;
    if (icon) {
      icon.setAttribute('width', '12');
      icon.setAttribute('height', '12');
      btn.append(icon, ' ');
    }
    btn.append(text);
    btn.addEventListener('click', () => run(action.key));
    return btn;
  }

  /** Puts the actions into `host` (Today's Pomodoro card and the sheet use this). */
  function fill(host, className = 'btn btn-primary btn-xs') {
    if (!host) return;
    const list = available();
    const sig = list.map((a) => `${a.key}:${a.label}`).join('|');
    if (host.dataset.pomoActions === sig) return;
    host.dataset.pomoActions = sig;
    host.replaceChildren(...list.map((a) => button(a, className, a.label)));
  }

  function render() {
    const list = available();
    const banner = $('pomo-actions-banner');
    if (banner) {
      banner.classList.toggle('hidden', !list.length);
      const inBreak = appCtx?.state?.pomodoro?.phase !== 'focus';
      const title = $('pomo-actions-title');
      if (title) title.textContent = inBreak ? 'Break time' : 'While you focus';
      fill($('pomo-actions-buttons'));
    }
    for (const host of doc()?.querySelectorAll?.('[data-pomo-actions-host]') || []) fill(host);
  }

  const api = {
    attach(ctx) {
      appCtx = ctx;
      if (started) return;
      started = true;
      const d = doc();
      d?.addEventListener('polykit:pomodoro', render);
      slots()?.onChange?.((what) => {
        if (what === 'pomodoroActions' || what === 'rollback') render();
      });
      render();
    },
    available,
    run,
    fill,
    render,
  };
  global.PolyKitPomodoroActions = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

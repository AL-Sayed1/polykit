// Break actions (UMD): what addons offer for a Pomodoro break earned by finishing a focus session (api.pomodoro.
// addBreakAction, core/addons.js). While such a break is on, the first one sits on Kip's card; all of them are in the
// Pomodoro sheet and on Today's Pomodoro card. Desktop Kip offers the first one when focus ends. With no addon, or
// outside an earned break, nothing here shows. (Addons put their own buttons in the top bar: core/topbarButtons.js.)
(function attachPolyKitBreakActions(global) {
  'use strict';

  let appCtx = null;
  let started = false;

  const doc = () => global.document;
  const $ = (id) => doc()?.getElementById(id) || null;
  const slots = () => global.PolyKitAddonSlots;

  /** The break actions to offer now: none unless the timer is in a break that a finished focus session earned. */
  function available(state = appCtx?.state) {
    const p = state?.pomodoro;
    if (!p || !p.earnedBreak || (p.phase !== 'short_break' && p.phase !== 'long_break')) return [];
    return slots()?.breakActions?.() || [];
  }

  function run(key) {
    const action = (slots()?.breakActions?.() || []).find((a) => a.key === key) || available()[0];
    if (!action) return false;
    appCtx?.features?.pomodoro?.closePomodoroSheet?.();
    Promise.resolve()
      .then(() => action.run())
      .catch((err) => console.error(`[addons] ${action.addonId} break action:`, err));
    return true;
  }

  function button(action, className, text) {
    const btn = doc().createElement('button');
    btn.type = 'button';
    btn.className = className;
    btn.dataset.breakAction = action.key;
    btn.title = action.title || action.label;
    btn.textContent = text;
    btn.addEventListener('click', () => run(action.key));
    return btn;
  }

  /** Puts the break actions into `host` (Today's Pomodoro card and the sheet use this). */
  function fill(host, className = 'btn btn-primary btn-xs') {
    if (!host) return;
    const list = available();
    const sig = list.map((a) => `${a.key}:${a.label}`).join('|');
    if (host.dataset.breakActions === sig) return;
    host.dataset.breakActions = sig;
    host.replaceChildren(...list.map((a) => button(a, className, a.label)));
  }

  function render() {
    const list = available();
    const first = list[0] || null;
    const kip = $('btn-kip-break-action');
    if (kip) {
      kip.classList.toggle('hidden', !first);
      if (first) {
        kip.textContent = first.label;
        kip.dataset.breakAction = first.key;
        kip.title = first.title || first.label;
      }
    }
    const banner = $('pomo-break-actions-banner');
    if (banner) {
      banner.classList.toggle('hidden', !list.length);
      fill($('pomo-break-actions-buttons'));
    }
    for (const host of doc()?.querySelectorAll?.('[data-break-actions-host]') || []) fill(host);
  }

  /** What desktop Kip offers when a focus session ends: { kind: 'break', key, label } or null. */
  function petOffer() {
    const first = available()[0];
    return first ? { kind: 'break', key: first.key, label: first.label.slice(0, 30) } : null;
  }

  const api = {
    attach(ctx) {
      appCtx = ctx;
      if (started) return;
      started = true;
      const d = doc();
      d?.addEventListener('polykit:pomodoro', render);
      slots()?.onChange?.((what) => {
        if (what === 'breakActions' || what === 'rollback') render();
      });
      $('btn-kip-break-action')?.addEventListener('click', (e) => run(e.currentTarget.dataset.breakAction));
      render();
    },
    available,
    run,
    fill,
    render,
    petOffer,
  };
  global.PolyKitBreakActions = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

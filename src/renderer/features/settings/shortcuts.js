// PolyKit renderer feature: Settings → Keyboard Shortcuts. The row on the page opens a popup to filter, record,
// toggle global access on merged actions, resolve conflicts, pause global keys, and reset.
(function attachPolyKitFeatureSettingsShortcuts(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../core/features.js');
  const factory = pkRegistry.define('settingsShortcuts', function createSettingsShortcuts(appCtx) {
    const { polykit, $, esc, toast } = appCtx;
    const Shortcuts = pkRoot.PolyKitShortcuts;
    const keys = pkRoot.PolyKitShortcutState;
    const Platform = pkRoot.PolyKitPlatform;
    const card = $('settings-shortcuts-card');
    if (!card) return {};

    const platform = keys.platform;
    const MODIFIER_KEYS = ['Control', 'Shift', 'Alt', 'Meta', 'AltGraph', 'CapsLock', 'OS'];
    const RESET_ICON = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>';

    // The row being recorded or resolving a conflict: { id, target: 'app' | 'global', held, pending, error, conflict, resetting }.
    let edit = null;

    const doc = card.ownerDocument;
    card.innerHTML = `
      <div>
        <div class="ix-85">Keyboard Shortcuts</div>
        <div class="ix-4" id="shortcuts-summary"></div>
      </div>
      <div class="wrap-flex">
        <span class="pill pill-neutral hidden" id="shortcuts-paused-pill">Global shortcuts paused</span>
        <span class="pill pill-warning hidden" id="shortcuts-taken">A global shortcut needs attention</span>
        <button type="button" class="btn btn-sm" id="btn-shortcuts-open" aria-haspopup="dialog">Manage Shortcuts…</button>
      </div>`;

    // A sheet of its own rather than PolyKitSheet, which holds one at a time and would close this for a confirm.
    const backdrop = doc.createElement('div');
    backdrop.className = 'sheet-backdrop pk-shortcuts hidden';
    backdrop.id = 'shortcuts-sheet';
    backdrop.innerHTML = `
      <div class="sheet pk-sc-sheet" role="dialog" aria-modal="true" aria-labelledby="shortcuts-title">
        <div class="pk-sc-head">
          <div class="pk-sc-intro">
            <h2 class="pk-sc-title" id="shortcuts-title">Keyboard Shortcuts</h2>
            <div class="pk-sc-sub">Select a key combination to change it. Changes save as you make them. <span class="pill pill-neutral pk-sc-global">Global</span> ones also work while you are in another app.</div>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" data-sc-close aria-label="Close">×</button>
        </div>
        <div class="pk-sc-paused-bar hidden" id="shortcuts-paused-bar">
          <span>Global shortcuts are paused so other apps receive all keys. In-app shortcuts still work inside PolyKit.</span>
          <button type="button" class="btn btn-xs btn-primary" data-sc-toggle-pause>Resume</button>
        </div>
        <input type="search" class="input pk-sc-filter" id="shortcuts-filter" placeholder="Filter shortcuts by name or key…" aria-label="Filter shortcuts by name or key" autocomplete="off" />
        <div id="shortcuts-list"></div>
        <div class="pk-sc-foot">
          <div class="pk-sc-foot-left">
            <button type="button" class="btn btn-sm" id="btn-shortcuts-reset-all">Reset All to Defaults</button>
            <button type="button" class="btn btn-ghost btn-sm" id="btn-shortcuts-pause-global" data-sc-toggle-pause>Pause Global</button>
          </div>
          <button type="button" class="btn btn-primary btn-sm" data-sc-close>Done</button>
        </div>
        <div class="pk-sc-live" id="shortcuts-live" role="status" aria-live="polite"></div>
      </div>`;
    doc.body.appendChild(backdrop);
    const list = backdrop.querySelector('#shortcuts-list');
    const filter = backdrop.querySelector('#shortcuts-filter');
    const live = backdrop.querySelector('#shortcuts-live');
    let opener = null;
    // Set when a press on the backdrop ended a recording: that press must not also close the popup.
    let keepOpen = false;
    const isOpen = () => !backdrop.classList.contains('hidden');

    const caps = (accel) => accel.split('+').filter(Boolean)
      .map((part) => `<kbd class="kbd pk-sc-key">${esc(Shortcuts.format(part, platform))}</kbd>`).join('');
    // "ctrl shift k", "Ctrl+Shift+K" and "⇧⌘K" all find the same row.
    const plain = (text) => String(text).toLowerCase().replace(/[\s+]/g, '');

    function matches(query, ...texts) {
      return !query || texts.some((text) => plain(text).includes(query));
    }

    function usedAccelerators() {
      const used = new Set();
      for (const a of Shortcuts.ACTIONS) {
        const b = keys.binding(a.id);
        if (b) used.add(b);
        const g = keys.globalBinding(a.id);
        if (g) used.add(g);
      }
      return used;
    }

    function recorderHtml() {
      if (edit.conflict) return `${caps(edit.pending)}`;
      const shown = edit.pending || edit.held.join('+');
      return shown ? caps(shown) : '<span class="pk-sc-prompt">Press keys…</span>';
    }

    function noteHtml() {
      if (edit.conflict) {
        const name = edit.conflict.target === 'global' ? `${edit.conflict.label} (Global)` : edit.conflict.label;
        return `<div class="pk-sc-note is-conflict">
            <span>Already used by <strong>${esc(name)}</strong>.</span>
            <span class="pk-sc-actions">
              <button type="button" class="btn btn-primary btn-xs" data-sc-replace>Replace</button>
              <button type="button" class="btn btn-ghost btn-xs" data-sc-cancel>Cancel</button>
            </span>
          </div>`;
      }
      const delKey = Platform.deleteKeyName(platform);
      if (edit.target === 'global') {
        return `<div class="pk-sc-note${edit.error ? ' is-error' : ''}">
            <span>${edit.error ? esc(edit.error) : `Esc cancels. ${delKey} uses the same key as in-app.`}</span>
            <span class="pk-sc-actions">
              <button type="button" class="btn btn-ghost btn-xs" data-sc-unbind>Same key</button>
              <button type="button" class="btn btn-ghost btn-xs" data-sc-cancel>Cancel</button>
            </span>
          </div>`;
      }
      return `<div class="pk-sc-note${edit.error ? ' is-error' : ''}">
          <span>${edit.error ? esc(edit.error) : `Esc cancels. ${delKey} removes the shortcut.`}</span>
          <span class="pk-sc-actions">
            <button type="button" class="btn btn-ghost btn-xs" data-sc-unbind>Remove</button>
            <button type="button" class="btn btn-ghost btn-xs" data-sc-cancel>Cancel</button>
          </span>
        </div>`;
    }

    function globalStatusPill(status) {
      if (status === 'taken') return ' <span class="pill pill-warning pk-sc-taken">Taken by another app or the system</span>';
      if (status === 'wayland') return ' <span class="pill pill-warning pk-sc-taken">Blocked by Wayland session</span>';
      return '';
    }

    function advisoryHtml(action, gInfo, status, used) {
      if (edit?.id === action.id || keys.isGlobalPaused()) return '';
      const activeGlobal = action.scope === 'global' ? Boolean(keys.binding(action.id)) : gInfo.enabled;
      if (!activeGlobal) return '';
      const gAccel = action.scope === 'global' ? keys.binding(action.id) : gInfo.accelerator;
      const suggestion = gAccel ? Shortcuts.suggestGlobalAlternative(gAccel, used, platform) : '';
      const suggestBtn = suggestion
        ? `<button type="button" class="btn btn-ghost btn-xs pk-sc-suggest" data-sc-suggest="${esc(suggestion)}">Use ${esc(Shortcuts.format(suggestion, platform))}${action.globalCapable ? ' globally' : ''}</button>`
        : '';
      if (status === 'wayland') {
        return `<div class="pk-sc-advisory is-warning"><span>Wayland blocks system-wide grabs.${action.globalCapable ? ' The in-app shortcut still works inside PolyKit.' : ''}</span></div>`;
      }
      if (status === 'taken') {
        return `<div class="pk-sc-advisory is-warning"><span>${action.globalCapable ? 'In-app shortcut still works inside PolyKit.' : 'Choose a different key combination.'}</span>${suggestBtn}</div>`;
      }
      const clash = Shortcuts.commonAppConflict(gAccel, platform);
      if (!clash) return '';
      return `<div class="pk-sc-advisory"><span>Also used in other apps (${esc(clash)}).</span>${suggestBtn}</div>`;
    }

    function globalSubRowHtml(action, gInfo, editingGlobal) {
      if (!action.globalCapable) return '';
      const hint = action.id === 'study.pomodoro' ? '<span class="pk-sc-global-hint">Starts or pauses timer</span>' : '';
      let right = '';
      if (editingGlobal) {
        right = `<button type="button" class="pk-sc-binding pk-sc-binding-sm${!edit.conflict ? ' is-recording' : ''}" data-sc-record-global aria-label="Recording global shortcut for ${esc(action.label)}">${recorderHtml()}</button>`;
      } else if (gInfo.enabled) {
        if (gInfo.custom && gInfo.accelerator) {
          right = `
            <button type="button" class="btn btn-ghost btn-xs" data-sc-global-same title="Follow the in-app shortcut">Same key</button>
            <button type="button" class="pk-sc-binding pk-sc-binding-sm" data-sc-record-global aria-label="Change global shortcut for ${esc(action.label)}: ${esc(keys.globalLabel(action.id))}">${caps(gInfo.accelerator)}</button>`;
        } else if (gInfo.accelerator) {
          right = `
            <span class="pk-sc-same-tag">Same key</span>
            <button type="button" class="btn btn-ghost btn-xs" data-sc-record-global>Customize…</button>`;
        } else {
          right = `<button type="button" class="btn btn-ghost btn-xs" data-sc-record-global>Set key…</button>`;
        }
      }
      return `
        <div class="pk-sc-global-row${gInfo.enabled ? ' is-on' : ''}">
          <label class="pk-sc-global-toggle">
            <input type="checkbox" class="toggle-switch toggle-switch-sm" data-sc-global-toggle${gInfo.enabled ? ' checked' : ''} aria-label="Enable global shortcut for ${esc(action.label)}" />
            <span>Work from any app</span>
            ${hint}
          </label>
          ${right ? `<div class="pk-sc-global-controls">${right}</div>` : ''}
        </div>`;
    }

    function rowHtml(action, used) {
      const editingApp = edit?.id === action.id && edit.target === 'app';
      const editingGlobal = edit?.id === action.id && edit.target === 'global';
      const editingAny = editingApp || editingGlobal;
      const accel = keys.binding(action.id);
      const gInfo = keys.globalInfo(action.id);
      const status = keys.state.globalStatus[action.id];
      const showGlobalPill = action.scope === 'global' || gInfo.enabled;
      const changed = action.id in keys.state.overrides || Shortcuts.globalKey(action.id) in keys.state.overrides;
      const value = editingApp ? recorderHtml() : accel ? caps(accel) : '<span class="pk-sc-unset">Not set</span>';
      return `
        <li class="pk-sc-row${editingAny ? ' is-editing' : ''}" data-action="${esc(action.id)}">
          <div class="pk-sc-text">
            <div class="pk-sc-name">${esc(action.label)}${showGlobalPill ? ' <span class="pill pill-neutral pk-sc-global">Global</span>' : ''}${globalStatusPill(status)}</div>
            ${action.description ? `<div class="pk-sc-desc">${esc(action.description)}</div>` : ''}
          </div>
          <div class="pk-sc-controls">
            ${changed && !editingAny ? `<button type="button" class="btn btn-ghost btn-xs pk-sc-reset" data-sc-reset title="Reset to default" aria-label="Reset ${esc(action.label)} to default">${RESET_ICON}</button>` : ''}
            <button type="button" class="pk-sc-binding${editingApp && !edit.conflict ? ' is-recording' : ''}" data-sc-record aria-label="Change shortcut for ${esc(action.label)}: ${esc(keys.label(action.id))}">${value}</button>
          </div>
          ${editingApp ? noteHtml() : ''}
          ${globalSubRowHtml(action, gInfo, editingGlobal)}
          ${editingGlobal ? noteHtml() : ''}
          ${advisoryHtml(action, gInfo, status, used)}
        </li>`;
    }

    function contextRowHtml(item) {
      const shown = item.keys.map((token) => `<kbd class="kbd pk-sc-key">${esc(Shortcuts.format(token, platform))}</kbd>`).join('');
      return `
        <li class="pk-sc-row is-fixed">
          <div class="pk-sc-text"><div class="pk-sc-name">${esc(item.label)}</div></div>
          <div class="pk-sc-controls"><span class="pk-sc-fixed">${shown}</span></div>
        </li>`;
    }

    function renderSummary() {
      const changed = new Set(Object.keys(keys.state.overrides).map(Shortcuts.baseActionId)).size;
      card.querySelector('#shortcuts-summary').textContent = changed ? `${changed} changed from the defaults.` : 'All on their default keys.';
      const statuses = Object.values(keys.state.globalStatus);
      const issue = statuses.includes('taken') || statuses.includes('wayland');
      card.querySelector('#shortcuts-taken').classList.toggle('hidden', !issue);
      card.querySelector('#shortcuts-paused-pill').classList.toggle('hidden', !keys.isGlobalPaused());
    }

    function render() {
      renderSummary();
      if (!isOpen()) return;
      const paused = keys.isGlobalPaused();
      backdrop.querySelector('#shortcuts-paused-bar').classList.toggle('hidden', !paused);
      backdrop.querySelector('#btn-shortcuts-pause-global').textContent = paused ? 'Resume Global' : 'Pause Global';

      const query = plain(filter.value);
      const focused = backdrop.contains(doc.activeElement) && doc.activeElement.closest('[data-action]')?.dataset.action;
      const focusedAttr = backdrop.contains(doc.activeElement) && (doc.activeElement.hasAttribute('data-sc-record-global')
        ? '[data-sc-record-global]'
        : doc.activeElement.hasAttribute('data-sc-global-toggle')
          ? '[data-sc-global-toggle]'
          : '[data-sc-record]');
      const collapsed = new Set([...list.querySelectorAll('details:not([open])')].map((d) => d.dataset.category));
      const used = usedAccelerators();
      const sections = Shortcuts.CATEGORIES.map((category) => {
        const actions = Shortcuts.ACTIONS.filter((a) => a.category === category.id
          && matches(
            query,
            a.label,
            a.description,
            a.globalDescription,
            a.scope === 'global' || a.globalCapable ? 'global any app' : '',
            category.label,
            keys.label(a.id),
            a.globalCapable ? keys.globalLabel(a.id) : '',
          ));
        const fixed = Shortcuts.CONTEXT_KEYS.filter((c) => c.category === category.id
          && matches(query, c.label, category.label, ...c.keys.map((k) => Shortcuts.format(k, platform))));
        if (!actions.length && !fixed.length) return '';
        return `
          <details class="pk-sc-section" data-category="${category.id}"${query || !collapsed.has(category.id) ? ' open' : ''}>
            <summary>${esc(category.label)}</summary>
            <ul>${actions.map((a) => rowHtml(a, used)).join('')}${fixed.map(contextRowHtml).join('')}</ul>
          </details>`;
      }).join('');
      list.innerHTML = sections || '<div class="pk-sc-empty">No shortcuts match that.</div>';
      const targetId = edit?.id || focused;
      const targetSel = edit ? (edit.target === 'global' ? '[data-sc-record-global]' : '[data-sc-record]') : focusedAttr;
      if (targetId && targetSel) list.querySelector(`[data-action="${targetId}"] ${targetSel}`)?.focus({ preventScroll: true });
      backdrop.querySelector('#btn-shortcuts-reset-all').disabled = !Object.keys(keys.state.overrides).length;
    }

    function listen(on) {
      const method = on ? 'addEventListener' : 'removeEventListener';
      window[method]('keydown', onKeyDown, true);
      window[method]('keyup', onKeyUp, true);
      window[method]('blur', cancel);
      document[method]('pointerdown', onPointerDown, true);
    }

    async function start(id, target = 'app') {
      if (edit) cancel();
      edit = { id, target, held: [], pending: '', error: '', conflict: null };
      // Global keys and menu accelerators are released first, so a combination already in use can be recorded.
      await polykit.shortcuts.setRecording(true);
      if (edit?.id !== id || edit?.target !== target) return;
      listen(true);
      render();
      live.textContent = 'Recording. Press the new keys, or Escape to cancel.';
    }

    function stopRecording() {
      listen(false);
      polykit.shortcuts.setRecording(false);
    }

    function cancel() {
      if (!edit) return;
      if (!edit.conflict) stopRecording();
      edit = null;
      live.textContent = '';
      render();
    }

    async function commit(accelerator, replace = false) {
      const { id, target, conflict } = edit;
      if (!conflict) stopRecording();
      const res = target === 'global'
        ? await polykit.shortcuts.setGlobal(id, { enabled: true, accelerator: accelerator || null, replace })
        : await polykit.shortcuts.set(id, accelerator, replace);
      if (edit?.id !== id || edit?.target !== target) return;
      if (res?.success) {
        edit = null;
        keys.apply(res);
        live.textContent = 'Shortcut saved.';
      } else if (res?.conflict) {
        edit = { id, target, held: [], pending: accelerator, error: '', conflict: res.conflict };
        live.textContent = res.message;
      } else {
        edit = null;
        toast(res?.message || 'That shortcut could not be saved');
      }
      render();
    }

    function onKeyDown(e) {
      // While a conflict is shown, Enter and Tab work its buttons; Escape dismisses it.
      if (edit.conflict) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const bare = !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey;
      if (bare && e.key === 'Escape') return cancel();
      if (bare && (e.key === 'Backspace' || e.key === 'Delete')) return commit('');
      edit.held = Shortcuts.modifiersOf(e, platform);
      edit.pending = '';
      edit.error = '';
      if (!MODIFIER_KEYS.includes(e.key)) {
        const check = Shortcuts.validate(Shortcuts.eventToAccelerator(e, platform), platform, edit.target === 'global' ? null : Shortcuts.getAction(edit.id));
        if (check.ok) edit.pending = check.accelerator;
        else edit.error = check.reason;
      }
      render();
    }

    // Committed on release. macOS sends no keyup for a letter while Command is held, so any release counts.
    function onKeyUp(e) {
      if (edit.conflict) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (edit.pending) return commit(edit.pending);
      edit.held = Shortcuts.modifiersOf(e, platform);
      render();
    }

    function onPointerDown(e) {
      if (e.target.closest?.('.pk-sc-row.is-editing')) return;
      keepOpen = e.target === backdrop;
      cancel();
    }

    async function toggleGlobal(id, enabled) {
      if (edit) cancel();
      const res = await polykit.shortcuts.setGlobal(id, { enabled });
      if (res?.success) {
        keys.apply(res);
        live.textContent = enabled ? 'Global shortcut enabled.' : 'Global shortcut disabled.';
      } else {
        toast(res?.message || 'Could not update global shortcut');
        render();
      }
    }

    async function useSameKey(id) {
      if (edit) cancel();
      const res = await polykit.shortcuts.setGlobal(id, { enabled: true, accelerator: null });
      if (res?.success) {
        keys.apply(res);
        live.textContent = 'Global shortcut now matches the in-app shortcut.';
      } else {
        toast(res?.message || 'Could not update global shortcut');
      }
    }

    async function applySuggestion(id, accelerator) {
      if (edit) cancel();
      const action = Shortcuts.getAction(id);
      const res = action?.globalCapable
        ? await polykit.shortcuts.setGlobal(id, { enabled: true, accelerator })
        : await polykit.shortcuts.set(id, accelerator);
      if (res?.success) {
        keys.apply(res);
        live.textContent = 'Shortcut saved.';
      } else {
        toast(res?.message || 'That shortcut could not be saved');
      }
    }

    async function toggleGlobalPaused() {
      if (edit) cancel();
      const next = !keys.isGlobalPaused();
      const res = await polykit.shortcuts.setGlobalPaused(next);
      if (res?.success) {
        keys.apply(res);
        toast(next ? 'Global shortcuts paused' : 'Global shortcuts resumed');
      }
    }

    async function reset(id, replace = false) {
      const res = await polykit.shortcuts.reset(id, replace);
      if (res?.success) return keys.apply(res);
      if (res?.conflict) {
        edit = { id, target: 'app', held: [], pending: keys.defaults[id], error: '', conflict: res.conflict, resetting: true };
        listen(true);
        live.textContent = res.message;
        return render();
      }
      toast(res?.message || 'That shortcut could not be reset');
    }

    async function resetAll() {
      const ok = await pkRoot.PolyKitSheet.open({
        title: 'Reset all shortcuts?',
        text: 'Every shortcut goes back to its default keys.',
        buttons: [{ label: 'Cancel', value: null }, { label: 'Reset All', danger: true, value: true }],
      });
      if (!ok) return;
      const res = await polykit.shortcuts.reset();
      if (res?.success) {
        keys.apply(res);
        toast('Shortcuts reset to their defaults');
      }
    }

    // Escape ends a recording, then clears the filter, then closes. Tab stays inside.
    function onSheetKey(e) {
      if (doc.querySelector('.pk-sheet-backdrop')) return; // the Reset All confirm is on top
      if (e.key === 'Tab') {
        const stops = [...backdrop.querySelectorAll('button:not([disabled]), input, summary')];
        const at = stops.indexOf(doc.activeElement);
        const next = e.shiftKey ? (at <= 0 ? stops.length - 1 : null) : (at === -1 || at === stops.length - 1 ? 0 : null);
        if (next === null) return;
        e.preventDefault();
        stops[next]?.focus();
        return;
      }
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      if (edit) cancel();
      else if (filter.value) {
        filter.value = '';
        render();
      } else close();
    }

    function open() {
      if (isOpen()) return;
      opener = doc.activeElement;
      keepOpen = false;
      filter.value = '';
      backdrop.classList.remove('hidden');
      doc.addEventListener('keydown', onSheetKey, true);
      render();
      filter.focus();
    }

    function close() {
      if (!isOpen()) return;
      cancel(); // also registers the global keys again
      doc.removeEventListener('keydown', onSheetKey, true);
      backdrop.classList.add('hidden');
      opener?.focus?.();
    }

    card.querySelector('#btn-shortcuts-open').addEventListener('click', open);
    backdrop.addEventListener('pointerdown', (e) => {
      if (e.target !== backdrop) return;
      if (keepOpen) keepOpen = false;
      else close();
    });
    backdrop.addEventListener('change', (e) => {
      const toggle = e.target.closest('[data-sc-global-toggle]');
      if (!toggle) return;
      const row = toggle.closest('[data-action]');
      if (row) toggleGlobal(row.dataset.action, toggle.checked);
    });
    backdrop.addEventListener('click', (e) => {
      if (e.target.closest('[data-sc-close]')) return close();
      if (e.target.closest('#btn-shortcuts-reset-all')) return resetAll();
      if (e.target.closest('[data-sc-toggle-pause]')) return toggleGlobalPaused();
      const row = e.target.closest('[data-action]');
      if (!row) return;
      const id = row.dataset.action;
      if (e.target.closest('[data-sc-replace]')) {
        const { pending, resetting } = edit;
        if (!resetting) return commit(pending, true);
        listen(false);
        edit = null;
        return reset(id, true);
      }
      if (e.target.closest('[data-sc-cancel]')) return cancel();
      if (e.target.closest('[data-sc-unbind]')) return commit('');
      if (e.target.closest('[data-sc-reset]')) return reset(id);
      if (e.target.closest('[data-sc-global-same]')) return useSameKey(id);
      const suggest = e.target.closest('[data-sc-suggest]');
      if (suggest) return applySuggestion(id, suggest.dataset.scSuggest);
      if (e.target.closest('[data-sc-record-global]') && !(edit?.id === id && edit?.target === 'global')) return start(id, 'global');
      if (e.target.closest('[data-sc-record]') && !(edit?.id === id && edit?.target === 'app')) return start(id, 'app');
    });
    filter.addEventListener('input', () => {
      if (edit) cancel();
      render();
    });

    keys.onChange(render);
    appCtx.views?.registerView({ id: 'settings', onHide: close });
    render();
    return { render, cancel, open, close };
  });
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { name: 'settingsShortcuts', factory };
  }
})(typeof window !== 'undefined' ? window : globalThis);

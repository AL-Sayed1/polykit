// PolyKit renderer feature: Calendar → the Calendars button: what is shown (tasks, classes, each feed and imported file,
// the layers of addons), and adding, refreshing or removing a calendar.
(function attachPolyKitCalendarSources(pkRoot) {
  'use strict';

  const { esc } = pkRoot.PolyKitEscape || require('../../../shared/escape');
  const COLORS = [['#58B2BA', 'Teal'], ['#E09132', 'Amber'], ['#6FB07F', 'Green'], ['#A984C9', 'Violet'], ['#DF6449', 'Coral'], ['#C78A5B', 'Bronze']];

  /** create({ button, appApi, loadEvents(force), onChange }) */
  function create({ button, appApi, loadEvents, onChange }) {
    const { polykit, state } = appApi;
    const toast = (msg, opts) => appApi.toast(msg, opts);
    const icon = (name, size = 15) => pkRoot.PolyKitIcons.svg(name, size);
    const isOn = (key) => (key in state.calLayers ? Boolean(state.calLayers[key]) : true);

    /** Feeds and imported files as one list. `keep(list)` puts the answer of a change back in the state. */
    const files = () => [
      ...(state.icsSubscriptions || []).map((s) => ({ ...s, feed: true, color: s.color || '#58B2BA' })),
      ...(state.importedCalendars || []).map((c) => ({ ...c, feed: false, color: c.color || '#A984C9' })),
    ];

    function take(res) {
      if (!res?.success) {
        toast(res?.message || 'That did not work');
        return false;
      }
      if (res.icsSubscriptions) state.icsSubscriptions = res.icsSubscriptions;
      if (res.importedCalendars) state.importedCalendars = res.importedCalendars;
      return true;
    }

    const setFile = (file, enabled) => (file.feed ? polykit.calendars.updateSubscription(file.id, { enabled }) : polykit.calendars.updateImported(file.id, { enabled }));

    async function toggle(key) {
      if (!key.startsWith('file:')) {
        state.calLayers[key] = !isOn(key);
        onChange();
        return;
      }
      const file = files().find((f) => f.id === key.slice(5));
      if (!file) return;
      // One switch each. The switch for all of them, which older versions had, gives way the first time one is turned on.
      const shown = isOn('ics') && file.enabled !== false;
      if (!isOn('ics')) {
        for (const other of files()) if (other.id !== file.id && other.enabled !== false) take(await setFile(other, false));
        state.calLayers.ics = true;
      }
      if (take(await setFile(file, !shown))) await loadEvents(false);
      onChange();
    }

    async function remove(id) {
      const file = files().find((f) => f.id === id);
      if (!file) return;
      const sure = await pkRoot.PolyKitSheet.confirm({
        title: `Remove “${file.name}”?`,
        text: file.feed ? 'Its events leave the calendar. To have them back, add its link again.' : 'Its events leave the calendar. To have them back, import the file again.',
        confirmLabel: 'Remove',
        danger: true,
      });
      if (!sure || !take(await (file.feed ? polykit.calendars.removeSubscription(id) : polykit.calendars.removeImported(id)))) return;
      await loadEvents(false);
      onChange();
      toast(`Removed ${file.name}`);
    }

    async function addLink() {
      const body = pkRoot.document.createElement('div');
      body.className = 'pk-cp-add';
      body.innerHTML = `
        <label><span class="field-label">Link</span><input type="url" class="input" data-link placeholder="https://… or webcal://…" autocomplete="off" spellcheck="false" /></label>
        <label><span class="field-label">Name</span><input type="text" class="input" data-name placeholder="University, Club, Family" maxlength="60" /></label>
        <div class="pk-cp-colors" role="radiogroup" aria-label="Color">${COLORS.map(([hex, name], i) => `<button type="button" role="radio" aria-checked="${!i}" aria-label="${name}" title="${name}" data-color="${hex}" style="background:${hex}"></button>`).join('')}</div>
        <details><summary>Where do I find the link?</summary>
          <p><b>Google Calendar:</b> Settings, your calendar, then “Secret address in iCal format”.</p>
          <p><b>Outlook on the web:</b> Settings, Calendar, Shared calendars, then publish one and copy its ICS link.</p>
          <p><b>Apple:</b> share the calendar, turn on Public Calendar and copy its link.</p>
        </details>
        <p class="pk-cp-add-error" role="alert" hidden></p>`;
      const q = (sel) => body.querySelector(sel);
      let color = COLORS[0][0];
      body.addEventListener('click', (e) => {
        const dot = e.target.closest('[data-color]');
        if (!dot) return;
        color = dot.dataset.color;
        for (const el of body.querySelectorAll('[data-color]')) el.setAttribute('aria-checked', String(el === dot));
      });
      const save = async () => {
        const fail = (text) => {
          q('.pk-cp-add-error').textContent = text;
          q('.pk-cp-add-error').hidden = false;
          q('[data-link]').focus();
        };
        const url = q('[data-link]').value.trim();
        if (!/^(https?|webcal):\/\/\S+$/i.test(url)) return fail('Paste the whole link. It starts with https:// or webcal://.');
        const res = await polykit.calendars.addSubscription({ name: q('[data-name]').value.trim() || 'My calendar', url, color });
        if (!res?.success) return fail(res?.message || 'That link did not work.');
        take(res);
        return true;
      };
      body.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' || !e.target.matches('input')) return;
        e.preventDefault();
        body.closest('.pk-sheet').querySelector('.btn-primary').click();
      });
      const added = await pkRoot.PolyKitSheet.open({
        title: 'Add a calendar',
        text: 'Its events show in PolyKit and stay up to date by themselves.',
        body,
        buttons: [{ label: 'Cancel', value: false }, { label: 'Add Calendar', primary: true, value: save }],
      });
      if (!added) return;
      state.calLayers.ics = true;
      toast('Added. Getting its events…');
      await loadEvents(true);
      onChange();
    }

    async function importFile() {
      const res = await polykit.calendars.importIcsFile();
      if (res?.canceled || !take(res)) return;
      state.calLayers.ics = true;
      await loadEvents(false);
      onChange();
      toast(res.importedCount === 1 ? 'Imported the calendar' : `Imported ${res.importedCount} calendars`);
    }

    async function refresh() {
      toast('Refreshing your calendars…');
      await loadEvents(true);
      onChange();
      toast('Calendars are up to date');
    }

    button.addEventListener('click', () => pkRoot.PolyKitPopover.open({
      anchor: button,
      label: 'Calendars',
      className: 'pk-filter-pop pk-cp-pop',
      build(panel, { close, reposition }) {
        const row = (key, label, color, on, file = null) => `
          <div class="pk-cp-source">
            <button type="button" role="menuitemcheckbox" aria-checked="${on}" data-cal-layer="${esc(key)}"><i>${on ? icon('check', 14) : ''}</i><i class="pk-dot" style="background:${esc(color)}"></i><span>${esc(label)}</span></button>
            ${file ? `<button type="button" class="pk-cp-remove" data-cal-remove="${esc(file.id)}" title="Remove ${esc(file.name)}" aria-label="Remove ${esc(file.name)}">${icon('close', 13)}</button>` : ''}
          </div>`;
        const fill = () => {
          const list = files();
          const feeds = list.some((f) => f.feed);
          const last = state.outlook?.lastFeedSyncAt;
          panel.innerHTML = `
            <div class="pk-filter-group"><h4>Show</h4>
              ${row('tasks', 'Tasks', 'var(--accent)', isOn('tasks'))}
              ${row('schedule', 'Classes', 'var(--green)', isOn('schedule'))}
              ${(pkRoot.PolyKitAddonSlots?.calendarLayers?.() || []).map((l) => row(l.key, l.label, l.color, isOn(l.key))).join('')}
              ${list.map((f) => row(`file:${f.id}`, f.name, f.color, isOn('ics') && f.enabled !== false, f)).join('')}
            </div>
            <div class="pk-filter-group">
              <button type="button" data-cal-do="link"><i>${icon('plus', 14)}</i><span>Add a calendar link…</span></button>
              <button type="button" data-cal-do="import"><i>${icon('download', 14)}</i><span>Import a calendar file (.ics)…</span></button>
              ${feeds ? `<button type="button" data-cal-do="refresh"><i>${icon('repeat', 14)}</i><span>Refresh now</span>${last ? `<small>${esc(new Date(last).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))}</small>` : ''}</button>` : ''}
            </div>`;
          reposition();
        };
        fill();
        panel.addEventListener('click', async (e) => {
          const { calLayer, calRemove, calDo } = e.target.closest('button')?.dataset || {};
          if (calLayer) {
            await toggle(calLayer);
            fill();
            panel.querySelector(`[data-cal-layer="${CSS.escape(calLayer)}"]`)?.focus();
          } else if (calRemove) {
            close(true);
            remove(calRemove);
          } else if (calDo) {
            close(true);
            ({ link: addLink, import: importFile, refresh })[calDo]();
          }
        });
        panel.addEventListener('keydown', (e) => {
          const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
          if (!step) return;
          e.preventDefault();
          const all = [...panel.querySelectorAll('button:not(.pk-cp-remove)')];
          all[(all.indexOf(e.target) + step + all.length) % all.length].focus();
        });
      },
    }));

    return { addLink };
  }

  pkRoot.PolyKitCalendarSources = { create };
  if (typeof module !== 'undefined' && module.exports) module.exports = pkRoot.PolyKitCalendarSources;
})(typeof window !== 'undefined' ? window : globalThis);

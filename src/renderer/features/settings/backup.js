// PolyKit renderer feature: Settings → Export and import. The main process picks the files; this asks for the
// password and shows what a backup holds before anything is replaced.
(function attachPolyKitSettingsBackup(pkRoot) {
  'use strict';

  const MIN_PASSWORD = 8;
  let appApi = null;
  const $ = (id) => pkRoot.document.getElementById(id);
  const toast = (msg) => appApi?.toast(msg);
  const api = () => appApi?.polykit?.backup;

  function el(tag, props = {}, children = []) {
    const node = Object.assign(pkRoot.document.createElement(tag), props);
    for (const child of children) node.appendChild(child);
    return node;
  }

  function passwordField(label, autocomplete) {
    const input = el('input', { type: 'password', className: 'input', autocomplete, maxLength: 200 });
    input.setAttribute('aria-label', label);
    input.placeholder = label;
    return input;
  }

  const problem = () => {
    const node = el('p', { className: 'pk-sheet-text pk-backup-error' });
    node.setAttribute('role', 'alert');
    return node;
  };

  /** Asks whether sign-ins travel too. Resolves with { password } ('' for none), or null. */
  function askExport() {
    const include = el('input', { type: 'checkbox', className: 'toggle-switch toggle-switch-sm' });
    const first = passwordField('Password (at least 8 characters)', 'new-password');
    const again = passwordField('Repeat the password', 'new-password');
    const note = el('p', { className: 'pk-sheet-text', textContent: 'The whole file is encrypted with it. Without the password the backup cannot be opened, and it cannot be recovered.' });
    const fields = el('div', { className: 'pk-backup-fields hidden' }, [first, again, note]);
    const error = problem();
    include.addEventListener('change', () => {
      fields.classList.toggle('hidden', !include.checked);
      error.textContent = '';
      if (include.checked) first.focus();
    });
    const label = el('label', { className: 'row-flex' }, [include, el('span', { textContent: 'Include sign-ins, calendar feed links and addon data' })]);
    return pkRoot.PolyKitSheet.open({
      title: 'Export your data',
      text: 'Settings, tasks, decks, review history, notebooks, Today, Kip and installed addons. Offline course files and caches are left out.',
      body: el('div', { className: 'pk-backup-body' }, [label, fields, error]),
      buttons: [
        { label: 'Cancel', value: null },
        {
          label: 'Export…',
          primary: true,
          value: () => {
            if (!include.checked) return { password: '' };
            if (first.value.length < MIN_PASSWORD) error.textContent = `Use at least ${MIN_PASSWORD} characters.`;
            else if (first.value !== again.value) error.textContent = 'The two passwords are different.';
            else return { password: first.value };
            return undefined;
          },
        },
      ],
    });
  }

  async function exportData() {
    const choice = await askExport();
    if (!choice) return;
    toast('Exporting…');
    const res = await api().export(choice);
    if (res?.success) toast(res.logins ? `Saved ${res.fileName}, with sign-ins` : `Saved ${res.fileName}, without sign-ins`);
    else if (!res?.canceled) toast(res?.message || 'Could not export');
  }

  function askPassword(message) {
    const input = passwordField('Backup password', 'current-password');
    const error = problem();
    error.textContent = message;
    return pkRoot.PolyKitSheet.open({
      title: 'This backup is encrypted',
      body: el('div', { className: 'pk-backup-body' }, [input, error]),
      buttons: [
        { label: 'Cancel', value: null },
        { label: 'Open', primary: true, value: () => input.value || undefined },
      ],
    });
  }

  function describe(info) {
    const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
    const made = info.created ? new Date(info.created).toLocaleString() : 'an unknown date';
    const lines = [
      `Made on ${made}: ${count(info.tasks, 'task')}, ${count(info.decks, 'deck')}, ${count(info.pages, 'notebook page')}.`,
      info.logins ? 'It includes sign-ins.' : 'It has no sign-ins, so the ones on this computer stay.',
    ];
    if (info.addons.length) lines.push(`Addons run with full access to your data. This backup installs: ${info.addons.join(', ')}.`);
    lines.push('What is here now is replaced, and kept in a backup-before-import folder inside the data folder.');
    return lines.join(' ');
  }

  async function importData() {
    const picked = await api().pick();
    if (!picked?.success) {
      if (!picked?.canceled) toast(picked?.message || 'Could not open that file');
      return;
    }
    let info = null;
    let message = '';
    while (!info) {
      let password = '';
      if (picked.encrypted) {
        password = await askPassword(message);
        if (!password) return void api().discard();
      }
      const res = await api().inspect({ password });
      if (res?.success) info = res;
      else if (picked.encrypted) message = res?.message || 'Could not open the backup';
      else return void toast(res?.message || 'Could not open the backup');
    }
    const sure = await pkRoot.PolyKitSheet.confirm({
      title: 'Replace your data with this backup?',
      text: describe(info),
      confirmLabel: 'Replace and Restart',
      danger: true,
    });
    if (!sure) return void api().discard();
    const res = await api().apply();
    if (!res?.success) toast(res?.message || 'Could not import');
  }

  // One export or import at a time, whatever is double-clicked.
  let busy = false;
  const once = (run) => async () => {
    if (busy) return;
    busy = true;
    try {
      await run();
    } finally {
      busy = false;
    }
  };

  function attach(appCtx) {
    appApi = appCtx.api;
    $('btn-set-export')?.addEventListener('click', once(exportData));
    $('btn-set-import')?.addEventListener('click', once(importData));
    // An addon offers a backup (api.backup.stage): the same choice as importing one.
    api()?.onStaged?.(({ addon, info }) => once(async () => {
      const sure = await pkRoot.PolyKitSheet.confirm({
        title: `Restore the backup from ${addon}?`,
        text: describe(info),
        confirmLabel: 'Replace and Restart',
        danger: true,
      });
      if (!sure) return void api().discard();
      const res = await api().apply();
      if (!res?.success) toast(res?.message || 'Could not restore');
    })());
  }

  pkRoot.PolyKitSettingsBackup = { attach, describe };
})(typeof window !== 'undefined' ? window : globalThis);

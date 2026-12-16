// The settings row: where the task files are, and buttons to change that or sync now.
PolyKitAddons.register('task-sync-folder', (api) => {
  const row = api.settings.addRow({
    section: 'data',
    title: 'Task folder',
    description: 'Your tasks are kept as JSON files in this folder. Edit either side.',
    html: '<button type="button" class="btn btn-sm" data-act="choose">Choose folder…</button> <button type="button" class="btn btn-sm" data-act="sync">Sync now</button> <p data-role="where" class="task-sync-folder-where"></p>',
  });
  const where = row.querySelector('[data-role="where"]');
  const show = (res) => { if (res?.folder) where.textContent = res.folder; };
  row.querySelector('[data-act="choose"]').addEventListener('click', async () => show(await api.invoke('chooseFolder')));
  row.querySelector('[data-act="sync"]').addEventListener('click', async () => {
    const res = await api.invoke('sync');
    show(res);
    api.toast(res?.success ? `Synced: ${res.toFolder} to the folder, ${res.toPolyKit} to PolyKit, ${res.conflicts} kept as copies` : res?.message || 'Sync failed');
  });
  api.invoke('folder').then(show);
});

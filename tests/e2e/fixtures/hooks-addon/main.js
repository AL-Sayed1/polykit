// Test addon main module: a Moodle data provider and the Moodle connection.
exports.activate = (api) => {
  api.moodle.provide('core_files_get_files', async (params) => ({
    via: 'provider',
    asked: params,
    files: [{ filename: 'notes.pdf', filesize: 2048, isdir: false, url: 'https://moodle.example/pluginfile.php/1/user/private/notes.pdf' }],
  }));
  // A second claim on the same name is turned down with a note in Settings.
  const second = api.moodle.provide('core_files_get_files', async () => ({}));
  api.ipc.handle('files:list', async () => ({
    second: second === null,
    signedIn: api.moodle.signedIn(),
    siteUrl: api.moodle.siteUrl(),
    res: await api.moodle.call('core_files_get_files', { contextid: -1, filearea: 'private' }),
    providers: api.moodle.providers(),
  }));
  api.ipc.handle('alerts:try', async () => {
    let unknown = '';
    try { api.notify('x', 'y', { category: 'not-listed' }); } catch (err) { unknown = err.message; }
    return {
      first: api.notify('Demo', 'Once only', { category: 'alerts', once: 'k1' }),
      again: api.notify('Demo', 'Once only', { category: 'alerts', once: 'k1' }),
      quiet: api.notify('Quiet', 'Off by default', { category: 'quiet' }),
      unknown,
    };
  });
};

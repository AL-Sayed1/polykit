// Test addon main module: a capability on the bus, and alerts.
exports.activate = (api) => {
  api.capabilities.provide('demo.files', { list: () => ['old.pdf'] });
  // Claiming the name again replaces this addon's own claim instead of adding a second one.
  api.capabilities.provide('demo.files', { list: () => ['notes.pdf'] });
  api.ipc.handle('files:list', async () => ({
    files: api.capabilities.get('demo.files').list(),
    providers: api.capabilities.list('demo.files').length,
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

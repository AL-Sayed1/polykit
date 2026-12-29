'use strict';

// The addon store's page (src/renderer/features/store/) and its main-process side (src/main/addonStore.js).
function register({ ipcMain, addonStore }) {
  if (!addonStore) return;
  const id = (value) => String(value || '').slice(0, 80);

  /** What is known right now; `refresh` asks the repositories again first ('force' also when they were just asked). */
  ipcMain.handle('addonStore:state', async (_e, refresh) => {
    if (refresh) await addonStore.refresh({ force: refresh === 'force' });
    return addonStore.state();
  });
  ipcMain.handle('addonStore:preview', async (_e, link) => {
    const { _found, ...res } = await addonStore.preview(String(link || ''));
    return res;
  });
  ipcMain.handle('addonStore:add', (_e, link) => addonStore.add(String(link || '')));
  ipcMain.handle('addonStore:remove', (_e, source, addons) => addonStore.remove(id(source), { addons: addons === true }));
  ipcMain.handle('addonStore:setAuto', (_e, source, on) => addonStore.setAuto(id(source), on === true));
  ipcMain.handle('addonStore:acceptMove', (_e, source) => addonStore.acceptMove(id(source)));
  ipcMain.handle('addonStore:lookup', (_e, wanted) => addonStore.lookup((Array.isArray(wanted) ? wanted : []).slice(0, 100).map((w) => ({ id: id(w?.id), repository: String(w?.repository || '').slice(0, 1000) }))));
  ipcMain.handle('addonStore:get', (_e, source, addon, agreed) => addonStore.get(id(source), id(addon), { agreed: agreed === true }));
  ipcMain.handle('addonStore:installFile', (_e, bytes) => addonStore.installFile(bytes));
  ipcMain.handle('addonStore:finish', (_e, addon) => addonStore.finish(id(addon)));
  ipcMain.handle('addonStore:uninstall', (_e, addon) => addonStore.uninstall(id(addon)));
  ipcMain.handle('addonStore:setEnabled', (_e, addon, on) => addonStore.setEnabled(id(addon), on === true));
  ipcMain.handle('addonStore:picture', (_e, source, addon, index) => addonStore.picture(id(source), id(addon), Number(index)));
}

module.exports = { register };

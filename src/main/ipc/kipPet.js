'use strict';

// Desktop Kip. Channels used by the main window's Kip bridge are checked against the main window's
// webContents, the pet page's channels against the pet window's and the panel's against the panel's, so none can
// act as another.
const { cleanCapture } = require('../kipPanel');

function register(ctx) {
  const { ipcMain, kipPet, colorPicker, kipPanel } = ctx;
  if (!kipPet) return;
  const fail = (message) => ({ success: false, message });
  const fromMain = (e) => kipPet.isMainSender(e?.sender);
  const fromPet = (e) => kipPet.isPetSender(e?.sender);
  const point = (p) => (p && typeof p === 'object' ? { x: Number(p.x), y: Number(p.y) } : null);

  ipcMain.handle('kipPet:popOut', (e, p) => (fromMain(e) ? kipPet.popOut(point(p)) : fail('kipPet:popOut is only available to the main window')));
  ipcMain.handle('kipPet:toggle', (e) => (fromMain(e) ? kipPet.toggle() : fail('kipPet:toggle is only available to the main window')));
  ipcMain.handle('kipPet:openMenu', (e) => (fromMain(e) ? kipPet.openMenu() : fail('kipPet:openMenu is only available to the main window')));
  ipcMain.handle('kipPet:dockBack', (e) => (fromMain(e) || fromPet(e) ? kipPet.dockBack() : fail('kipPet:dockBack: unknown sender')));
  ipcMain.handle('kipPet:getState', () => ({ success: true, ...kipPet.getState() }));
  ipcMain.handle('kipPet:publish', (e, snapshot) => (fromMain(e) ? kipPet.publish(snapshot) : fail('kipPet:publish is only available to the main window')));
  ipcMain.handle('kipPet:bridgeReady', (e) => (fromMain(e) ? kipPet.markBridgeReady() : fail('kipPet:bridgeReady is only available to the main window')));

  ipcMain.handle('kipPet:action', (e, id, payload) => (fromPet(e) ? kipPet.action(id, payload) : fail('kipPet:action is only available to Kip')));
  ipcMain.handle('kipPet:moveBy', (e, dx, dy) => (fromPet(e) ? kipPet.moveBy(Number(dx), Number(dy)) : fail('unknown sender')));
  // Ends a carry: Kip's own page after a drag, or the main window after pulling him out of his card.
  ipcMain.handle('kipPet:dragEnd', (e) => (fromPet(e) || fromMain(e) ? kipPet.dragEnd() : fail('unknown sender')));
  ipcMain.handle('kipPet:yank', (e) => (fromMain(e) ? kipPet.yank() : fail('kipPet:yank is only available to the main window')));
  ipcMain.handle('kipPet:setSize', (e, size) => (fromPet(e) || fromMain(e) ? kipPet.setSize(String(size)) : fail('unknown sender')));
  ipcMain.handle('kipPet:tuck', (e, on) => (fromPet(e) || fromMain(e) ? kipPet.tuck(typeof on === 'boolean' ? on : undefined) : fail('unknown sender')));
  ipcMain.handle('kipPet:setRegions', (e, rects) => (fromPet(e) ? kipPet.setRegions(rects) : fail('unknown sender')));
  ipcMain.handle('kipPet:activate', (e) => (fromPet(e) ? kipPet.activate() : fail('unknown sender')));
  ipcMain.handle('kipPet:release', (e) => (fromPet(e) ? kipPet.release() : fail('unknown sender')));
  ipcMain.handle('kipPet:setPrefs', (e, prefs) => (fromPet(e) ? kipPet.setPrefs(prefs) : fail('unknown sender')));

  if (kipPanel) {
    const fromPanel = (e) => kipPanel.isPanelSender(e?.sender);
    ipcMain.handle('kipPet:capture', (e, data) => {
      if (!fromPet(e)) return fail('kipPet:capture is only available to Kip');
      const clean = cleanCapture(data);
      return clean ? kipPanel.open('capture', clean) : fail('I only take text, web links and pictures');
    });
    ipcMain.handle('kipPet:reply', (e, id, result) => (fromMain(e) ? kipPanel.reply(Number(id), result) : fail('unknown sender')));
    ipcMain.handle('kipPanel:ready', (e) => (fromPanel(e) ? kipPanel.describe() : fail('unknown sender')));
    ipcMain.handle('kipPanel:request', (e, kind, payload) => (fromPanel(e) ? kipPanel.request(String(kind), payload) : fail('unknown sender')));
    ipcMain.handle('kipPanel:resize', (e, height) => (fromPanel(e) ? kipPanel.resize(height) : fail('unknown sender')));
    ipcMain.handle('kipPanel:close', (e) => (fromPanel(e) ? kipPanel.close() : fail('unknown sender')));
  }

  const fromPicker = (e) => Boolean(colorPicker?.isPickerSender(e?.sender));
  ipcMain.handle('colorPicker:pick', (e, hex) => (fromPicker(e) ? colorPicker.pick(hex) : fail('unknown sender')));
  ipcMain.handle('colorPicker:cancel', (e) => (fromPicker(e) ? colorPicker.cancel() : fail('unknown sender')));
}

module.exports = { register };

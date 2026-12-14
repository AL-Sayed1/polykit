'use strict';

const { getOpenFiles } = require('../openFiles');

// Today dashboard: layout, AI widgets (and their proxied fetches), sticky notes and approved web origins.
const { validateFrameUrl } = require('../../shared/frameUrl');
const fs = require('fs');
const path = require('path');
const { BUILT_IN_ORIGINS } = require('../frameGuards');
const widgetShare = require('../../shared/widgetShare');

function register(ctx) {
  const { app, ipcMain, store, dialog, getMainWindow, dashboardLayoutStore, dashboardWidgetStore, dashboardNoteStore, widgetFetcher, checkEmbed } = ctx;

  const run = (fn) => {
    try {
      return { success: true, ...fn() };
    } catch (err) {
      return { success: false, conflict: err.code === 'REVISION_CONFLICT', message: err.message };
    }
  };
  const widgetSummary = ({ html, ...rest }) => rest;
  const requireString = (value, name) => {
    if (typeof value !== 'string' || !value || value.length > 80) throw new Error(`${name} is required`);
    return value;
  };
  const changed = (payload) => {
    const win = getMainWindow();
    if (win && !win.isDestroyed?.()) win.webContents?.send?.('dashboard:changed', payload);
  };
  const approvedOrigins = () => store.loadConfig().dashboard?.iframe_origins || [];

  ipcMain.handle('dashboard:getLayout', () => run(() => dashboardLayoutStore.get()));

  ipcMain.handle('dashboard:saveLayout', (_, payload = {}) => run(() => {
    const expected = payload.expectedRevision;
    if (expected !== null && typeof expected !== 'string') throw new Error('expectedRevision must be a string or null');
    return dashboardLayoutStore.save(payload.layout, { expectedRevision: expected });
  }));

  ipcMain.handle('dashboard:resetLayout', () => run(() => dashboardLayoutStore.reset()));

  ipcMain.handle('dashboard:listWidgets', () => run(() => ({ widgets: dashboardWidgetStore.list() })));

  ipcMain.handle('dashboard:removeWidget', (_, id) => run(() => {
    const removed = dashboardWidgetStore.remove(requireString(id, 'id'));
    if (removed) changed({ type: 'widgets' });
    return { removed };
  }));

  ipcMain.handle('dashboard:approveWidget', (_, payload = {}) => run(() => {
    const expectedRevision = requireString(payload.expectedRevision, 'expectedRevision');
    const widget = dashboardWidgetStore.approve(requireString(payload.id, 'id'), { expectedRevision, shareData: payload.shareData === true });
    return { widget: widgetSummary(widget) };
  }));

  // The code preview on the approval card. Shown as text; it is not run.
  ipcMain.handle('dashboard:getWidgetSource', (_, id) => run(() => {
    const widget = dashboardWidgetStore.get(requireString(id, 'id'));
    if (!widget) throw new Error('Widget not found');
    return { html: widget.html, revision: widget.revision };
  }));

  // pk.fetch. The service re-checks approval, domain, address and limits from the stored widget.
  ipcMain.handle('dashboard:widgetFetch', async (_, payload = {}) => {
    const { id, url } = payload || {};
    if (typeof id !== 'string' || !id || id.length > 80 || typeof url !== 'string' || url.length > 2048) {
      return { success: false, message: 'dashboard:widgetFetch needs { id, url }' };
    }
    return widgetFetcher.fetch(id, url);
  });

  ipcMain.handle('dashboard:confirmWidgetAction', (_, payload = {}) => run(() => {
    const widget = dashboardWidgetStore.confirmAction(requireString(payload.id, 'id'), requireString(payload.action, 'action'));
    return { widget: widgetSummary(widget) };
  }));

  ipcMain.handle('dashboard:readNote', (_, instanceId) => run(() => dashboardNoteStore.read(requireString(instanceId, 'instanceId'))));

  ipcMain.handle('dashboard:writeNote', (_, payload = {}) => run(() => dashboardNoteStore.write(
    requireString(payload.instanceId, 'instanceId'),
    payload.text,
    { expectedRevision: payload.expectedRevision }
  )));

  ipcMain.handle('dashboard:deleteNote', (_, instanceId) => run(() => ({
    removed: dashboardNoteStore.remove(requireString(instanceId, 'instanceId')),
  })));

  // Video players PolyKit already shows on course pages need no extra approval.
  // Sharing: one widget saved as a .pkwidget file, and a file a classmate sent opened again.
  ipcMain.handle('dashboard:exportWidget', async (_, payload = {}) => {
    try {
      let text;
      let title;
      if (typeof payload.id === 'string') {
        const record = dashboardWidgetStore.get(requireString(payload.id, 'id'));
        if (!record) throw new Error('Widget not found');
        text = widgetShare.buildShareFile('ai', record);
        title = record.title;
      } else {
        text = widgetShare.buildShareFile('web-page', payload.web);
        title = payload.web?.title;
      }
      let folder = '';
      try {
        folder = app?.getPath?.('downloads') || '';
      } catch {
        folder = '';
      }
      const answer = await dialog.showSaveDialog(getMainWindow(), {
        title: 'Share widget',
        defaultPath: path.join(folder, widgetShare.fileName(title)),
        buttonLabel: 'Save',
        filters: [{ name: 'PolyKit widget', extensions: [widgetShare.EXTENSION] }],
      });
      if (answer?.canceled || !answer?.filePath) return { success: false, cancelled: true };
      let file = answer.filePath;
      if (path.extname(file).toLowerCase() !== `.${widgetShare.EXTENSION}`) file += `.${widgetShare.EXTENSION}`;
      fs.writeFileSync(file, text, 'utf8');
      return { success: true, path: file, name: path.basename(file) };
    } catch (err) {
      return { success: false, message: err.message };
    }
  });

  function openShared(text) {
    const parsed = widgetShare.parseShareFile(text);
    if (!parsed.ok) throw new Error(parsed.message);
    if (parsed.kind === 'web-page') return { kind: 'web-page', config: parsed.config };
    // A new, unapproved copy: the person who opens it reviews what it asks for and its code first.
    const widget = dashboardWidgetStore.upsert(parsed.widget, { source: 'shared' });
    changed({ type: 'widgets' });
    return { kind: 'ai', id: widget.id, title: widget.title };
  }

  // A file dropped on Today arrives as its text.
  ipcMain.handle('dashboard:importWidget', (_, text) => run(() => {
    if (typeof text !== 'string' || text.length > widgetShare.MAX_FILE_BYTES * 2) throw new Error('This is not a PolyKit widget file.');
    return openShared(text);
  }));

  // `openId`: a widget opened from the file manager (src/main/openFiles.js) instead of the dialog.
  ipcMain.handle('dashboard:openWidgetFile', async (_, payload) => {
    let picked = '';
    if (payload?.openId) {
      try {
        picked = getOpenFiles().take(payload.openId, 'widget');
      } catch (err) {
        return { success: false, message: err.message };
      }
    } else {
      const answer = await dialog.showOpenDialog(getMainWindow(), {
        title: 'Add a shared widget',
        buttonLabel: 'Add',
        properties: ['openFile'],
        filters: [{ name: 'PolyKit Widget', extensions: [widgetShare.EXTENSION] }],
      });
      if (answer?.canceled || !answer?.filePaths?.[0]) return { success: false, cancelled: true };
      picked = answer.filePaths[0];
    }
    return run(() => {
      const file = picked;
      if (fs.statSync(file).size > widgetShare.MAX_FILE_BYTES) throw new Error('The file is too large to be a PolyKit widget.');
      return openShared(fs.readFileSync(file, 'utf8'));
    });
  });

  ipcMain.handle('dashboard:getOrigins', () => run(() => ({ origins: [...new Set([...BUILT_IN_ORIGINS, ...approvedOrigins()])] })));

  // Asked before saving a Web page widget: does the site allow being shown inside another app?
  ipcMain.handle('dashboard:checkEmbed', async (_, url) => {
    if (typeof url !== 'string' || url.length > 2000) return { success: false, message: 'dashboard:checkEmbed needs a URL' };
    if (typeof checkEmbed !== 'function') return { success: true, embeddable: null };
    return { success: true, ...(await checkEmbed(url)) };
  });

  // The confirmation is a native dialog owned by the main process: page content cannot answer it.
  ipcMain.handle('dashboard:approveOrigin', async (_, url) => {
    const checked = validateFrameUrl(url);
    if (!checked.ok) return { success: false, message: checked.message };
    const origins = approvedOrigins();
    if (origins.includes(checked.origin) || BUILT_IN_ORIGINS.includes(checked.origin)) return { success: true, origin: checked.origin, url: checked.url };
    const answer = await dialog.showMessageBox(getMainWindow(), {
      type: 'question',
      buttons: ['Allow this site', 'Cancel'],
      defaultId: 1,
      cancelId: 1,
      title: 'Embed a web page',
      message: `Allow ${checked.origin} on your Today page?`,
      detail: 'The page loads from the internet inside a sandboxed frame. It cannot read anything in PolyKit. Only allow sites you trust.',
    });
    if (answer?.response !== 0) return { success: false, cancelled: true, message: 'The site was not allowed.' };
    return run(() => {
      store.saveConfig({ dashboard: { iframe_origins: [...origins, checked.origin] } });
      return { origin: checked.origin, url: checked.url };
    });
  });
}

module.exports = { register };

'use strict';

// CodeRunner IPC (Stage K4): local grading of study coderunner cards, toolchain detection, custom toolchains and
// the OS-specific installer. Code runs ONLY from these channels (explicit Run/Check clicks in the renderer) —
// never from MCP. Test cases, language and limits are always read from the deck store; the renderer only sends
// the student's source. Install commands are looked up here from hints.js; the renderer never sends a command.

const { spawn } = require('child_process');
const path = require('path');
const { installHint } = require('../../services/codeRunner/hints');
const { resolveCommand } = require('../../services/codeRunner/toolchains');
const settingsStore = require('../../services/codeRunner/settingsStore');

const ID_MAX = 128;
const SOURCE_MAX = 64 * 1024;

const isId = (v) => typeof v === 'string' && v.length > 0 && v.length <= ID_MAX;

function findCard(studyDeckStore, deckId, cardId) {
  if (typeof studyDeckStore.findCard === 'function') {
    return studyDeckStore.findCard(cardId, isId(deckId) ? deckId : null);
  }
  const tryDeck = (id) => {
    const deck = studyDeckStore.getDeck(id);
    const card = deck && Array.isArray(deck.cards) ? deck.cards.find((c) => c.id === cardId) : null;
    return card ? { deck, card } : null;
  };
  if (isId(deckId)) {
    const hit = tryDeck(deckId);
    if (hit) return hit;
  }
  for (const d of studyDeckStore.listDecks(null) || []) {
    if (d.id === deckId) continue;
    const hit = tryDeck(d.id);
    if (hit) return hit;
  }
  return null;
}

function register(ctx) {
  const { ipcMain, dialog, store, studyDeckStore, codeRunner, getMainWindow } = ctx;
  const platform = ctx.platform || process.platform;
  const dataDir = () => store.getUserDataDir();
  const settings = () => settingsStore.loadSettings(dataDir());
  const runKey = (deckId, cardId) => `${deckId}::${cardId}`;

  ipcMain.handle('coderunner:detect', async (_, opts = {}) => {
    try {
      const refresh = Boolean(opts && opts.refresh);
      const res = await codeRunner.detect({ customToolchains: settings().customToolchains, refresh });
      return { success: true, ...res };
    } catch (err) {
      return { success: false, message: String(err?.message || err) };
    }
  });

  ipcMain.handle('coderunner:run', async (_, payload = {}) => {
    const { deckId = null, cardId, source, scope = 'all' } = payload || {};
    if (!isId(cardId)) return { success: false, message: 'A card id is required.' };
    if (deckId !== null && deckId !== undefined && !isId(deckId)) return { success: false, message: 'Invalid deck id.' };
    if (typeof source !== 'string') return { success: false, message: 'Source code must be a string.' };
    if (source.length > SOURCE_MAX) return { success: false, message: `Code is too long (max ${SOURCE_MAX / 1024} KB).` };
    if (scope !== 'all' && scope !== 'examples') return { success: false, message: 'scope must be "all" or "examples".' };
    let cfg;
    try {
      cfg = settings();
    } catch (err) {
      return { success: false, message: String(err?.message || err) };
    }
    if (!cfg.warningAcknowledged) return { success: false, code: 'needs_ack', message: 'Confirm that PolyKit may run code on this computer.' };
    const hit = findCard(studyDeckStore, deckId, cardId);
    if (!hit) return { success: false, message: 'Card not found.' };
    const { deck, card } = hit;
    if (card.type !== 'coderunner') return { success: false, message: 'This card is not a programming question.' };
    const key = runKey(deck.id, card.id);
    if (codeRunner.isRunning(key)) return { success: false, code: 'busy', message: 'This question is already running.' };
    const result = await codeRunner.runTests({
      language: card.language,
      source,
      testCases: card.testCases || [],
      codeTemplate: card.codeTemplate || '',
      timeLimitSec: card.timeLimitSec,
      compareMode: card.compareMode || 'trim',
      scope,
      customToolchains: cfg.customToolchains,
      runKey: key,
    });
    if (result.status === 'error' || result.status === 'busy') return { success: false, code: result.status, message: result.message };
    return { success: true, result: { ...result, scope } };
  });

  ipcMain.handle('coderunner:cancel', (_, payload = {}) => {
    const { deckId, cardId } = payload || {};
    if (!isId(cardId)) return { success: false, message: 'A card id is required.' };
    const hit = isId(deckId) ? { deck: { id: deckId } } : findCard(studyDeckStore, null, cardId);
    if (!hit) return { success: false, message: 'Card not found.' };
    return { success: true, cancelled: codeRunner.cancel(runKey(hit.deck.id, cardId)) };
  });

  ipcMain.handle('coderunner:acknowledge', () => {
    const res = settingsStore.saveSettings(dataDir(), { warningAcknowledged: true });
    return res.ok ? { success: true } : { success: false, message: res.message };
  });

  ipcMain.handle('coderunner:getToolchains', () => {
    try {
      const s = settings();
      return { success: true, toolchains: s.customToolchains, warningAcknowledged: s.warningAcknowledged, platform };
    } catch (err) {
      return { success: false, message: String(err?.message || err), toolchains: [] };
    }
  });

  ipcMain.handle('coderunner:saveToolchains', (_, list) => {
    const res = settingsStore.saveSettings(dataDir(), { customToolchains: list });
    if (!res.ok) return { success: false, message: res.message };
    return { success: true, toolchains: res.settings.customToolchains };
  });

  // One-click installer: winget on Windows, Homebrew (in Terminal) on macOS — after a native confirmation.
  ipcMain.handle('coderunner:install', async (_, payload = {}) => {
    const languageId = String(payload?.languageId || '');
    if (!/^[a-z][a-z0-9_+#-]{0,31}$/.test(languageId)) return { success: false, message: 'Unknown language.' };
    const hint = installHint(languageId, { platform });
    if (!hint.canAutoInstall || !hint.packageId) {
      return { success: false, message: hint.docsUrl ? 'Use the download page to install this toolchain.' : 'No installer is available for this language.' };
    }
    const tool = platform === 'win32' ? 'winget' : 'Homebrew';
    const confirm = await dialog.showMessageBox(getMainWindow() || undefined, {
      type: 'question',
      buttons: ['Install', 'Cancel'],
      defaultId: 0,
      cancelId: 1,
      title: 'Install toolchain',
      message: `Install ${hint.packageId} with ${tool}?`,
      detail: `${platform === 'win32' ? 'A command window' : 'A Terminal window'} opens and runs:\n${hint.installCommand}\n\nWhen it finishes, choose Check again in PolyKit.`,
    });
    if (!confirm || confirm.response !== 0) return { success: false, cancelled: true, message: 'Install cancelled.' };
    try {
      if (platform === 'win32') {
        const winget = resolveCommand('winget', { platform, searchPath: process.env.PATH || '' }) || 'winget';
        const child = spawn(winget, ['install', '--id', hint.packageId, '-e', '--source', 'winget', '--accept-package-agreements', '--accept-source-agreements'], {
          detached: true,
          windowsHide: false,
          stdio: 'ignore',
          shell: false,
        });
        child.on('error', () => {});
        child.unref();
        return { success: true, message: 'winget is installing in a separate window. Choose Check again when it finishes.' };
      }
      if (platform === 'darwin') {
        const brew = ['/opt/homebrew/bin/brew', '/usr/local/bin/brew'].find((p) => resolveCommand(p, { platform, searchPath: '' }));
        if (!brew) return { success: false, message: 'Homebrew is not installed. Install it from https://brew.sh, or use the download page.' };
        // packageId matches PACKAGE_ID_RE (no quotes, spaces or shell characters), so it is safe inside the script string.
        const cmd = `${path.posix.normalize(brew)} install ${hint.cask ? '--cask ' : ''}${hint.packageId}`;
        const child = spawn('osascript', ['-e', 'tell application "Terminal" to activate', '-e', `tell application "Terminal" to do script "${cmd}"`], {
          detached: true,
          stdio: 'ignore',
          shell: false,
        });
        child.on('error', () => {});
        child.unref();
        return { success: true, message: 'Homebrew is installing in Terminal. Choose Check again when it finishes.' };
      }
      return { success: false, message: 'Automatic install is not available on this system.' };
    } catch (err) {
      return { success: false, message: String(err?.message || err) };
    }
  });
}

module.exports = { register, findCard };

'use strict';

// Window hardening helpers. Electron objects are injected so this module never requires 'electron'.

function stripHash(url) {
  return String(url || '').split('#')[0];
}

/**
 * Blocks every navigation away from the app's own index.html and every popup window.
 * http(s) popups (e.g. target=_blank links inside rendered Moodle HTML) open in the OS browser instead.
 */
function installNavigationGuards(win, { appIndexUrl, shell, log } = {}) {
  const wc = win?.webContents;
  if (!wc) return;
  const allowed = stripHash(appIndexUrl);

  wc.setWindowOpenHandler?.(({ url } = {}) => {
    try {
      const proto = new URL(String(url || '')).protocol;
      if (proto === 'https:' || proto === 'http:') shell?.openExternal?.(String(url));
    } catch {
      // ignore malformed URLs
    }
    return { action: 'deny' };
  });

  wc.on?.('will-navigate', (event, url) => {
    const target = typeof url === 'string' ? url : event?.url;
    if (stripHash(target) === allowed) return;
    event?.preventDefault?.();
    log?.warn('navigation', 'Blocked unexpected navigation', String(target || '').slice(0, 300));
  });

  wc.on?.('will-attach-webview', (event) => {
    event?.preventDefault?.();
  });
}

/** Routes renderer-side failures (console errors, crashes, CSP violations) into the main log. */
function installRendererDiagnostics(win, { log } = {}) {
  const wc = win?.webContents;
  if (!wc || !log) return;

  wc.on?.('console-message', ({ level, message, sourceId, lineNumber }) => {
    const text = String(message || '');
    if (level !== 'error' && !/Content Security Policy|Refused to/i.test(text)) return;
    log.error('renderer', text, `${sourceId || ''}:${lineNumber || 0}`);
  });
  wc.on?.('render-process-gone', (_event, details) => log.error('renderer', 'Render process gone', details));
  wc.on?.('did-fail-load', (_event, code, description, url) => {
    if (code === -3) return; // ERR_ABORTED is routine
    log.error('renderer', `did-fail-load ${code} ${description}`, String(url || '').slice(0, 300));
  });
  wc.on?.('preload-error', (_event, preloadPath, error) => log.error('renderer', `preload-error ${preloadPath}`, error));
}

/**
 * Loads the page again when its process dies, which can happen while PolyKit waits in the background: without this the
 * window comes back blank until PolyKit is restarted. A page that dies again within a minute, twice, is left alone.
 */
function installCrashRecovery(win, { log, now = Date.now } = {}) {
  const wc = win?.webContents;
  let recent = [];
  wc?.on?.('render-process-gone', (_event, details) => {
    if (details?.reason === 'clean-exit' || win.isDestroyed?.()) return;
    recent = recent.filter((at) => now() - at < 60000);
    if (recent.length >= 2) return;
    recent.push(now());
    log?.warn('window', 'Loading the page again after its process ended');
    // From a later turn: Chromium is still taking the old process down.
    setTimeout(() => { if (!win.isDestroyed?.()) wc.reload(); }, 200);
  });
}

const MAX_SUGGESTIONS = 5;

/** What a right click in a text field offers: corrections for a marked word first, then the usual edit commands. */
function editMenuItems(params, { contents, session }) {
  const items = [];
  const word = String(params.misspelledWord || '').trim();
  if (word) {
    const found = (params.dictionarySuggestions || []).slice(0, MAX_SUGGESTIONS);
    items.push(...(found.length
      ? found.map((label) => ({ label, click: () => contents.replaceMisspelling(label) }))
      : [{ label: 'No Suggestions', enabled: false }]));
    items.push({
      label: 'Add to Dictionary',
      click: () => {
        if (session.addWordToSpellCheckerDictionary(word)) contents.send('window:wordAdded', word);
      },
    }, { type: 'separator' });
  }
  const can = params.editFlags || {};
  items.push({ role: 'cut', enabled: Boolean(can.canCut) }, { role: 'copy', enabled: Boolean(can.canCopy) }, { role: 'paste', enabled: Boolean(can.canPaste) });
  const on = session.isSpellCheckerEnabled();
  // Beside a marked word, where one would turn the marks off; and everywhere while they are off, to turn them on again.
  if (word || (!on && params.formControlType !== 'input-password')) {
    items.push({ type: 'separator' }, { label: 'Check Spelling', type: 'checkbox', checked: on, click: () => session.setSpellCheckerEnabled(!on) });
  }
  return items;
}

/** The right-click menu of every text field in the window. A part of the page with its own menu keeps it. */
function installEditMenu(win, { Menu, session } = {}) {
  const contents = win?.webContents;
  if (!contents || !Menu || !session) return;
  contents.on?.('context-menu', (_event, params) => {
    if (params.isEditable) Menu.buildFromTemplate(editMenuItems(params, { contents, session })).popup({ window: win });
  });
}

module.exports = { installNavigationGuards, installRendererDiagnostics, installCrashRecovery, installEditMenu, editMenuItems, stripHash };

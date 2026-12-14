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

  wc.on?.('console-message', (event, level, message, line, sourceId) => {
    // Electron <= 35 passes positional args; newer versions pass a details object on the event.
    const details = event && typeof event === 'object' && 'message' in event ? event : null;
    const lvl = details ? details.level : level;
    const isError = lvl === 3 || lvl === 'error';
    const text = String(details ? details.message : message || '');
    if (!isError && !/Content Security Policy|Refused to/i.test(text)) return;
    const where = details ? `${details.sourceId || ''}:${details.lineNumber || 0}` : `${sourceId || ''}:${line || 0}`;
    log.error('renderer', text, where);
  });
  wc.on?.('render-process-gone', (_event, details) => log.error('renderer', 'Render process gone', details));
  wc.on?.('did-fail-load', (_event, code, description, url) => {
    if (code === -3) return; // ERR_ABORTED is routine
    log.error('renderer', `did-fail-load ${code} ${description}`, String(url || '').slice(0, 300));
  });
  wc.on?.('preload-error', (_event, preloadPath, error) => log.error('renderer', `preload-error ${preloadPath}`, error));
}

module.exports = { installNavigationGuards, installRendererDiagnostics, stripHash };

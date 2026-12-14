'use strict';

// Network and navigation rules for frames inside the main window. The page CSP allows `https:` frames
// (B4), so which origins actually load is decided here. Electron objects are injected.

const { REFUSED_ERRORS } = require('../shared/webEmbed');

const WIDGET_PROTOCOL = 'polykit-widget:';
// Players already embedded by course pages.
const BUILT_IN_ORIGINS = Object.freeze(['https://player.vimeo.com', 'https://www.youtube-nocookie.com', 'https://www.youtube.com']);

function isInsideWidget(frame) {
  for (let f = frame; f; f = f.parent) {
    if (String(f.url || '').startsWith(WIDGET_PROTOCOL)) return true;
  }
  return false;
}

/** True for a frame showing a web page (an embedded site), or nested inside one. */
function isInsideWebPage(frame) {
  for (let f = frame; f && f.parent; f = f.parent) {
    if (/^https?:/i.test(String(f.url || ''))) return true;
  }
  return false;
}

// An embedded page may move between web pages, never to file:, app protocols or other schemes.
const WEB_PAGE_TARGETS = /^(https:|about:|data:|blob:)/i;
// What a frame may ask for. The app's own page keeps Electron's defaults.
const FRAME_PERMISSIONS = Object.freeze(['fullscreen', 'clipboard-sanitized-write']);

function isAllowedPermission(permission, details) {
  return details?.isMainFrame !== false || FRAME_PERMISSIONS.includes(permission);
}

function originOf(url) {
  try {
    return new URL(url).origin;
  } catch {
    return '';
  }
}

/** Decision for a navigation request of a frame (not the main frame). */
function isAllowedFrameNavigation({ url, fromWidget, isDirectChild, approvedOrigins = [] }) {
  if (fromWidget) return false; // an AI widget may never navigate anywhere
  const target = String(url || '');
  if (/^http:/i.test(target)) return false;
  if (!/^https:/i.test(target)) return true; // about:, data:, blob:, file: are governed by the page CSP
  if (!isDirectChild) return true; // frames nested inside an approved page are that page's business
  const origin = originOf(target);
  return BUILT_IN_ORIGINS.includes(origin) || approvedOrigins.includes(origin);
}

function installFrameGuards({ webContents, session, getApprovedOrigins, getWebContentsId, onFrameRefused, log } = {}) {
  const warn = (url) => log?.warn?.('frames', 'Blocked frame request', String(url || '').slice(0, 200));

  // A site that refuses to be framed leaves a blank frame; tell the page so the widget can say why.
  webContents?.on?.('did-fail-load', (_event, code, _description, url, isMainFrame) => {
    if (isMainFrame || !REFUSED_ERRORS.includes(code) || !/^https:/i.test(String(url || ''))) return;
    onFrameRefused?.(String(url).slice(0, 2000));
  });

  webContents?.on?.('will-frame-navigate', (event) => {
    if (event.isMainFrame) return;
    // `event.frame` still shows the old document here, so this catches a widget leaving its page.
    const leavingWidget = isInsideWidget(event.frame);
    const webEscape = (isInsideWebPage(event.frame) || isInsideWebPage(event.initiator))
      && !WEB_PAGE_TARGETS.test(String(event.url || ''));
    if (!leavingWidget && !webEscape) return;
    event.preventDefault();
    warn(event.url);
  });

  // Electron grants permission requests by default; embedded pages must not get that.
  session?.setPermissionRequestHandler?.((_contents, permission, callback, details) => callback(isAllowedPermission(permission, details)));
  session?.setPermissionCheckHandler?.((_contents, permission, _origin, details) => isAllowedPermission(permission, details));

  session?.webRequest?.onBeforeRequest?.({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] }, (details, callback) => {
    const mainId = getWebContentsId?.();
    if (mainId !== undefined && details.webContentsId !== mainId) return callback({});
    const frame = details.frame || null;
    const fromWidget = isInsideWidget(frame);
    if (details.resourceType !== 'subFrame') {
      if (fromWidget) {
        warn(details.url);
        return callback({ cancel: true });
      }
      return callback({});
    }
    const allowed = isAllowedFrameNavigation({
      url: details.url,
      fromWidget,
      isDirectChild: !frame?.parent?.parent,
      approvedOrigins: getApprovedOrigins?.() || [],
    });
    if (!allowed) warn(details.url);
    return callback(allowed ? {} : { cancel: true });
  });
}

module.exports = { installFrameGuards, isAllowedFrameNavigation, isAllowedPermission, isInsideWidget, isInsideWebPage, BUILT_IN_ORIGINS };

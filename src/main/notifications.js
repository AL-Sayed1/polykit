'use strict';

// Native desktop notifications + icon cache. Moved verbatim from main.js (R3); Notification/nativeImage are injected.
const fs = require('fs');
const path = require('path');
const { sendDesktopNotification } = require('../services/osIntegration');

function createNotifications({ Notification, nativeImage, rootDir, focusMainWindow, openLink = focusMainWindow }) {
  const activeNotifications = new Set();
  let cachedNotificationIcon = null;

  function getNotificationIcon() {
    if (process.platform === 'darwin') return null;
    if (cachedNotificationIcon !== null) return cachedNotificationIcon || null;
    try {
      const iconPath = path.join(rootDir, 'assets', 'icon.png');
      if (nativeImage && typeof nativeImage.createFromPath === 'function' && fs.existsSync(iconPath)) {
        const img = nativeImage.createFromPath(iconPath);
        if (img && (typeof img.isEmpty !== 'function' || !img.isEmpty())) {
          cachedNotificationIcon = img;
          return cachedNotificationIcon;
        }
      }
    } catch {
      // ignore icon load failure
    }
    cachedNotificationIcon = false;
    return null;
  }

  /** opts.task: the id of the task it is about, which a click opens. opts.onClick: what an addon does on a click, once PolyKit is in front. */
  function showNativeNotification(title, body, opts = {}) {
    const res = sendDesktopNotification({
      title,
      body,
      silent: Boolean(opts.silent),
      icon: getNotificationIcon(),
      Notification,
      platform: process.platform,
      onClick: () => {
        if (opts.task) return openLink(`polykit://open/task/${encodeURIComponent(opts.task)}`);
        focusMainWindow();
        return opts.onClick?.();
      },
      isSmokeMode: process.env.POLYKIT_SMOKE_MODE === '1',
      allowFallback: opts.allowFallback !== false,
      activeSet: activeNotifications,
    });
    return Boolean(res.sent);
  }

  async function showNativeNotificationAsync(title, body, opts = {}) {
    const res = sendDesktopNotification({
      title,
      body,
      silent: Boolean(opts.silent),
      icon: getNotificationIcon(),
      Notification,
      platform: process.platform,
      onClick: () => focusMainWindow(),
      isSmokeMode: process.env.POLYKIT_SMOKE_MODE === '1',
      allowFallback: opts.allowFallback !== false,
      activeSet: activeNotifications,
    });
    const outcome = await res.promise;
    return {
      success: Boolean(outcome?.ok || res.sent),
      ok: Boolean(outcome?.ok),
      method: outcome?.method || res.method,
      error: outcome?.error || '',
    };
  }

  return { showNativeNotification, showNativeNotificationAsync, getNotificationIcon };
}

module.exports = { createNotifications };

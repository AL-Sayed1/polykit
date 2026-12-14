'use strict';

const os = require('os');

function register(ctx) {
  const { ipcMain, Notification, moodleClient, showNativeNotification, showNativeNotificationAsync, notifier } = ctx;

  // Notifier
  ipcMain.handle('notifier:saveSettings', (_, cfg = {}) => {
    moodleClient.reloadConfig();
    const updated = notifier.updateSettings({
      enabled: cfg.enabled,
      interval_minutes: cfg.interval_minutes,
      thresholds_hours: cfg.thresholds_hours,
      class_lead_minutes: cfg.class_lead_minutes,
      task_lead_hours: cfg.task_lead_hours,
      categories: cfg.categories,
      addon_categories: cfg.addon_categories,
    });
    if (updated.enabled && !notifier.timer && !notifier._initTimer) {
      notifier.start();
    }
    return { success: true, notifier: updated };
  });

  ipcMain.handle('notifier:test', async () => {
    const res = await showNativeNotificationAsync(
      'PolyKit Alerts Active',
      'Native desktop alerts are ready for your Moodle deadlines.'
    );
    const viaFallback = res.method === 'darwin-osascript';
    return {
      success: Boolean(res.ok),
      method: res.method,
      message: res.ok
        ? viaFallback
          ? 'Notification sent via macOS Notification Center!'
          : 'Native notification sent!'
        : res.error || 'Notifications unsupported or blocked by OS permissions.',
    };
  });

  ipcMain.handle('notifier:send', async (_, payload = {}) => {
    const title = String(payload?.title || 'PolyKit').slice(0, 140);
    const body = String(payload?.body || '').slice(0, 400);
    const silent = Boolean(payload?.silent);
    const res = await showNativeNotificationAsync(title, body, { silent });
    return {
      success: Boolean(res.ok),
      method: res.method,
      message: res.ok ? 'Notification sent' : res.error || 'Notifications unsupported.',
    };
  });
}

module.exports = { register };

'use strict';

// Theme / autostart / safe-settings helpers. Moved verbatim from main.js (R3); Electron objects are injected.
const os = require('os');
const fs = require('fs');
const { applyAutostart } = require('../services/osIntegration');

function normalizeTheme(val) {
  if (val === 'light' || val === 'dark' || val === 'system') return val;
  return 'system';
}

function redactSecret(msg, secret) {
  const text = String(msg || '');
  if (!secret || !text) return text;
  return text.split(String(secret)).join('[REDACTED]');
}

function createAppSettings({ app, nativeTheme, store, rootDir, readCampusSnapshot = () => null }) {
  function applyNativeTheme(theme) {
    const normalized = normalizeTheme(theme);
    try {
      if (nativeTheme && typeof nativeTheme === 'object') {
        nativeTheme.themeSource = normalized;
      }
    } catch {
      // Ignore when nativeTheme is unavailable in mock tests
    }
    return normalized;
  }

  function applyAutostartSetting(enabled) {
    const res = applyAutostart(Boolean(enabled), {
      app,
      platform: process.platform,
      execPath: process.execPath,
      isPackaged: Boolean(app && app.isPackaged),
      rootDir: rootDir,
      homedir: os.homedir(),
      fsModule: fs,
      isSmokeMode: process.env.POLYKIT_SMOKE_MODE === '1',
    });
    return Boolean(res.enabled);
  }

  function getSafeSettings() {
    const cfg = store.loadConfig();
    const snap = readCampusSnapshot();
    return {
      success: true,
      theme: normalizeTheme(cfg.theme),
      moodle: {
        base_url: cfg.moodle.base_url,
        connected: Boolean(cfg.moodle.token),
        hasToken: Boolean(cfg.moodle.token),
        user_info: cfg.moodle.user_info || null,
      },
      schedule: {
        source: snap?.scheduleSource || (snap?.schedule ? 'manual' : ''),
        synced_at: snap?.scheduleSyncedAt || snap?.schedule?.cachedAt || null,
        course_count: Array.isArray(snap?.schedule?.courses) ? snap.schedule.courses.length : 0,
      },
      notifier: cfg.notifier,
      autostart: Boolean(cfg.autostart),
      close_to_tray: cfg.close_to_tray !== false,
      arcade_fullscreen: cfg.arcade_fullscreen !== false,
      auto_update: cfg.auto_update !== false,
      pdf_credit: cfg.pdf_credit !== false,
      start_view: cfg.start_view || '',
      start_hidden: Boolean(cfg.start_hidden),
      topbar: cfg.topbar,
      study: cfg.study,
      offline_vault: cfg.offline_vault || { custom_dir: '' },
      pomodoro: cfg.pomodoro,
    };
  }

  return { applyNativeTheme, applyAutostartSetting, getSafeSettings };
}

module.exports = { createAppSettings, normalizeTheme, redactSecret };

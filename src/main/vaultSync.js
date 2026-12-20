'use strict';

// Offline vault background sync + polite auto-sync timers. LMS-agnostic: routes through addonHost.fileSources.
function createVaultSync({ getFileSources = () => null, offlineVault, downloadManager, getMainWindow }) {
  let vaultAutoSyncInitTimer = null;
  let vaultAutoSyncInterval = null;

  let vaultSyncInFlight = null;
  async function runVaultSyncAll({ minIntervalMs = 20 * 60 * 1000, forceRefresh = true } = {}) {
    if (vaultSyncInFlight) return vaultSyncInFlight;
    vaultSyncInFlight = (async () => {
      const registry = getFileSources();
      const active = registry?.list?.().map((s) => registry.get(s.id)).find((s) => s?.isAuthenticated?.()) || null;
      if (!active) {
        return { success: false, message: 'No authenticated course-file source connected.', status: offlineVault.getStatus() };
      }
      const res = await offlineVault.syncAllTrackedCourses(active, {
        forceRefresh,
        downloadManager,
        politeDelayMs: 600,
        minIntervalMs,
      });
      const mainWindow = getMainWindow();
      if (res?.changed && mainWindow && !mainWindow.isDestroyed?.() && mainWindow.webContents) {
        mainWindow.webContents.send('vault:updated', res);
      }
      return res;
    })().finally(() => {
      vaultSyncInFlight = null;
    });
    return vaultSyncInFlight;
  }

  function startAutoSync() {
    stopAutoSync();
    // Polite incremental offline vault background auto-sync (only if tracked courses exist & a file source is connected)
    vaultAutoSyncInitTimer = setTimeout(() => {
      const st = offlineVault.getStatus();
      if (Object.keys(st.courses || {}).length > 0) {
        runVaultSyncAll({ minIntervalMs: 20 * 60 * 1000, forceRefresh: true }).catch(() => {});
      }
    }, 90 * 1000);
    if (vaultAutoSyncInitTimer.unref) vaultAutoSyncInitTimer.unref();

    vaultAutoSyncInterval = setInterval(() => {
      const st = offlineVault.getStatus();
      if (Object.keys(st.courses || {}).length > 0) {
        runVaultSyncAll({ minIntervalMs: 20 * 60 * 1000, forceRefresh: true }).catch(() => {});
      }
    }, 45 * 60 * 1000);
    if (vaultAutoSyncInterval.unref) vaultAutoSyncInterval.unref();
  }

  function stopAutoSync() {
    if (vaultAutoSyncInitTimer) {
      clearTimeout(vaultAutoSyncInitTimer);
      vaultAutoSyncInitTimer = null;
    }
    if (vaultAutoSyncInterval) {
      clearInterval(vaultAutoSyncInterval);
      vaultAutoSyncInterval = null;
    }
  }

  return { runVaultSyncAll, startAutoSync, stopAutoSync };
}

module.exports = { createVaultSync };

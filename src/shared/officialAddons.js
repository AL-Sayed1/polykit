// When a list may update an installed addon. UMD: renderer <script> + require().
(function attachPolyKitOfficialAddons(global) {
  'use strict';

  /** Whether version `a` is later than `b`, number by number: 1.10.0 is later than 1.9.0. */
  function isNewer(a, b) {
    const parts = (v) => String(v || '').split(/[+-]/)[0].split('.').map((n) => Number(n) || 0);
    const [x, y] = [parts(a), parts(b)];
    for (let i = 0; i < 3; i += 1) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
    return false;
  }

  /**
   * Whether a list may update an installed addon (an entry of addons:list): its version is later, nothing is already
   * waiting for a restart, and the addon came from that list. One installed from a file is the official list's to update.
   */
  function hasUpdate(installed, addon, source) {
    if (!installed || installed.dev || installed.pendingInstall || installed.pendingUpdate || installed.pendingRemoval) return false;
    const own = installed.source ? installed.source === source?.id : Boolean(source?.official);
    return own && isNewer(addon?.version, installed.version);
  }

  const api = { isNewer, hasUpdate };

  global.PolyKitOfficialAddons = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
